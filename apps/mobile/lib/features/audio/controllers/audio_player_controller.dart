import 'dart:async';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';
import '../../../core/services/audio_video_focus_registry.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/services/user_sync_service.dart';
import '../../auth/auth_service.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';
import '../services/audio_local_store.dart';
import '../services/audio_playback_policy.dart';
import '../services/audio_playback_service.dart';
import '../services/audio_storage_service.dart';
import '../services/audio_sync_service.dart';

/// Result returned when completing a Screen-Off Video <-> Audio handoff on
/// returning to the foreground.
@immutable
class VideoHandoffCompletion {
  final Duration audioPosition;
  final bool wasAudioPlaying;
  final bool trackChangedDuringBackground;
  final int? alignmentOffsetSeconds;

  const VideoHandoffCompletion({
    required this.audioPosition,
    required this.wasAudioPlaying,
    required this.trackChangedDuringBackground,
    this.alignmentOffsetSeconds,
  });

  /// Target video timestamp in seconds, clamped to `>= 0`.
  int get targetVideoPositionSeconds {
    final raw = audioPosition.inSeconds - (alignmentOffsetSeconds ?? 0);
    return raw < 0 ? 0 : raw;
  }
}

/// Top-level single-authority audio playback arbiter.
///
/// Adheres to the project's Architecture Standard and Modern Audio Redesign Spec:
/// - Single derived immutable [AudioPlayerState] broadcast via [ChangeNotifier].
/// - Enforces [AudioPlaybackPolicy] across every `await` boundary so pausing
///   during load NEVER autoplays once a stream resolves.
/// - Coordinates tokenized focus exclusivity via [AudioVideoFocusRegistry].
/// - Supports Repeat (`off`/`all`/`one`), Shuffle, frozen 200-track queues,
///   smart `>= 95%` auto-played completion, wall-clock sleep timers, persisted
///   speed, `Stop and dismiss` persistence, unified sync, and Screen-Off
///   Video <-> Audio handoff.
class AudioPlayerController extends ChangeNotifier {
  static final AudioPlayerController instance = AudioPlayerController();

  static const int maxQueueSize = 200;
  static const double minPlaybackSpeed = 0.75;
  static const double maxPlaybackSpeed = 2.0;

  final AudioPlaybackService _playbackService;
  final AudioStorageService _storageService;
  final AudioSyncService _syncService;
  final AudioLocalStore _localStore;
  final UserSyncService _userSyncService;
  final UserPreferenceService _preferenceService;
  final AudioVideoFocusRegistry _focusRegistry;
  final AudioPlaybackPolicy _policy;
  final DateTime Function() _clock;
  final Random _random;

  AudioPlayerState _state = const AudioPlayerState();
  AudioPlayerState get state => _state;

  AudioPlaybackPolicy get policy => _policy;
  VideoAudioHandoffState? get activeVideoHandoff => _state.videoHandoffState;

  @visibleForTesting
  void setStateForTesting(AudioPlayerState newState) {
    _state = newState;
    notifyListeners();
  }

  StreamSubscription<Duration>? _posSub;
  StreamSubscription<Duration?>? _durSub;
  StreamSubscription<Duration>? _bufSub;
  StreamSubscription<PlayerState>? _stateSub;
  StreamSubscription<double>? _speedSub;
  StreamSubscription<PlayerException>? _errorSub;

  Timer? _positionSaveDebounce;
  Timer? _sleepTimer;
  DateTime? _lastPositionSaveTime;
  int? _lastSavedPositionSec;
  String? _loadedTrackId;
  bool _engineNeedsReload = false;
  bool _hasLocalSessionInteraction = false;
  int _queueEntryCounter = 0;

  List<AudioTrack> _originalQueue = const [];
  List<String> _originalQueueEntryIds = const [];

  String? _systemFocusToken;
  static const String _outputFocusToken = 'audio_output_disconnected';

  AudioPlayerController({
    AudioPlaybackService? playbackService,
    AudioStorageService? storageService,
    AudioSyncService? syncService,
    AudioLocalStore? localStore,
    UserSyncService? userSyncService,
    UserPreferenceService? preferenceService,
    AudioVideoFocusRegistry? focusRegistry,
    AudioPlaybackPolicy? policy,
    DateTime Function()? clock,
    Random? random,
    bool autoRestore = true,
  })  : _playbackService = playbackService ?? AudioPlaybackService(),
        _storageService = storageService ?? AudioStorageService(),
        _syncService = syncService ?? AudioSyncService.instance,
        _localStore = localStore ?? AudioLocalStore.instance,
        _userSyncService = userSyncService ?? UserSyncService.instance,
        _preferenceService = preferenceService ?? UserPreferenceService.instance,
        _focusRegistry = focusRegistry ?? AudioVideoFocusRegistry.instance,
        _policy = policy ?? AudioPlaybackPolicy(),
        _clock = clock ?? DateTime.now,
        _random = random ?? Random() {
    _wireAudioSessionCallbacks();
    _focusRegistry.addFocusListener(_onFocusEvent);
    _initStreams();
    if (autoRestore) {
      _restoreLastPlayedTrack();
    }
  }

  void _wireAudioSessionCallbacks() {
    _playbackService.onBecomingNoisy = () {
      // Output disconnected (e.g. headphones unplugged): pause permanently
      // until explicit Play clears the output blocker.
      _focusRegistry.acquire(
        AudioFocusOwner.output,
        token: _outputFocusToken,
      );
      _focusRegistry.release(_outputFocusToken, allowsResume: false);
    };

    _playbackService.onSystemInterruption = (
      bool begin, {
      required bool allowsResume,
    }) {
      if (begin) {
        _systemFocusToken ??= _focusRegistry.acquire(AudioFocusOwner.system);
      } else {
        final token = _systemFocusToken;
        _systemFocusToken = null;
        _focusRegistry.release(token, allowsResume: allowsResume);
      }
    };
  }

  void _onFocusEvent(AudioFocusEvent event) {
    if (event.begin) {
      _policy.acquire(event.token, event.owner);
      if (!_policy.state.mayPlay) {
        if (_state.isPlaying || _state.isLoading) {
          _state = _state.copyWith(status: AudioPlaybackStatus.paused);
          notifyListeners();
        }
        unawaited(_playbackService.pause());
        if (_state.currentTrack != null) {
          unawaited(flushPlayback());
        }
      }
    } else {
      _policy.release(
        event.token,
        systemAllowsResume: event.allowsResume,
      );
      if (_policy.state.mayPlay &&
          _state.currentTrack != null &&
          !_state.isPlaying) {
        unawaited(_resumeIfPermitted());
      }
    }
  }

  Future<void> _resumeIfPermitted() async {
    final generation = _policy.state.sourceGeneration;
    if (!_policy.permitsGeneration(generation)) return;
    final track = _state.currentTrack;
    if (track == null) return;

    if (_engineNeedsReload ||
        _loadedTrackId != track.id ||
        _playbackService.playerState.processingState == ProcessingState.idle) {
      await _loadAndPlayTrack(
        track,
        generation: generation,
        startPosSec: _state.position.inSeconds,
      );
      return;
    }

    if (!_policy.permitsGeneration(generation)) return;
    await _playbackService.play();
  }

  void _initStreams() {
    _posSub = _playbackService.positionStream.listen((pos) {
      if (_playbackService.processingState == ProcessingState.idle &&
          _state.currentTrack != null &&
          _state.position > Duration.zero &&
          pos == Duration.zero) {
        // Guard: Do not let an uninitialized/idle player position stream wipe out restored playhead
        return;
      }

      _state = _state.copyWith(position: pos);
      notifyListeners();

      final track = _state.currentTrack;
      if (track != null) {
        final effectiveDuration = _state.duration.inMilliseconds > 0
            ? _state.duration
            : Duration(seconds: track.durationSeconds);

        // Smart >= 95% auto-played completion
        if (isPositionCompleted(pos, effectiveDuration) &&
            !_state.isTrackPlayed(track.id)) {
          unawaited(_markTrackCompletedInternal(track, position: pos));
        }

        // Throttled persistence: save periodically during active playback (every 5 seconds)
        final now = _clock();
        if (_state.isPlaying &&
            pos.inSeconds != _lastSavedPositionSec &&
            (_lastPositionSaveTime == null ||
                now.difference(_lastPositionSaveTime!).inSeconds >= 5)) {
          _lastPositionSaveTime = now;
          _lastSavedPositionSec = pos.inSeconds;
          unawaited(_storageService.savePosition(track.id, pos.inSeconds));
          unawaited(_userSyncService.recordAudioPlayhead(
            trackId: track.id,
            positionSeconds: pos.inSeconds,
            durationSeconds: track.durationSeconds,
          ));
          unawaited(_syncService.pushPlayback(
            track: track,
            positionSeconds: pos.inSeconds,
            durationSeconds: track.durationSeconds,
          ));
        }

        _schedulePositionSave();
      }
    });

    _durSub = _playbackService.durationStream.listen((dur) {
      if (dur != null) {
        _state = _state.copyWith(duration: dur);
        notifyListeners();
      }
    });

    _bufSub = _playbackService.bufferedPositionStream.listen((buf) {
      _state = _state.copyWith(bufferedPosition: buf);
      notifyListeners();
    });

    _speedSub = _playbackService.speedStream.listen((spd) {
      _state = _state.copyWith(speed: spd);
      notifyListeners();
    });

    _stateSub = _playbackService.playerStateStream.listen((ps) {
      final prevStatus = _state.status;
      AudioPlaybackStatus newStatus = prevStatus;
      bool justCompleted = false;
      if (ps.processingState == ProcessingState.loading ||
          ps.processingState == ProcessingState.buffering) {
        newStatus = _policy.state.mayPlay
            ? AudioPlaybackStatus.loading
            : AudioPlaybackStatus.paused;
      } else if (ps.processingState == ProcessingState.completed) {
        newStatus = AudioPlaybackStatus.completed;
        justCompleted = prevStatus != AudioPlaybackStatus.completed;
      } else if (ps.playing) {
        if (!_policy.state.mayPlay) {
          // Enforce single-authority invariant: never allow unapproved audio.
          unawaited(_playbackService.pause());
          newStatus = AudioPlaybackStatus.paused;
        } else {
          newStatus = AudioPlaybackStatus.playing;
        }
      } else {
        newStatus = _state.isSessionDismissed
            ? AudioPlaybackStatus.idle
            : AudioPlaybackStatus.paused;
      }

      if (newStatus != _state.status) {
        _state = _state.copyWith(status: newStatus);
        notifyListeners();
      }
      if (justCompleted) {
        _onTrackCompleted();
      }
    });

    _errorSub = _playbackService.errorStream.listen((error) {
      // Async playback failures (mid-stream 403s, dropped connections) surface
      // here rather than through the load future; surface them in the UI.
      if (_state.currentTrack != null &&
          _state.status != AudioPlaybackStatus.error) {
        _state = _state.copyWith(
          status: AudioPlaybackStatus.error,
          errorMessage: errorMessageFrom(error),
        );
        notifyListeners();
      }
    });
  }

  /// Returns `true` when [position] has reached `>= 95%` of [duration].
  static bool isPositionCompleted(Duration position, Duration duration) {
    if (duration.inMilliseconds <= 0) return false;
    return position.inMilliseconds >= (duration.inMilliseconds * 0.95).round();
  }

  Future<void> _markTrackCompletedInternal(
    AudioTrack track, {
    required Duration position,
  }) async {
    final updatedPlayed = Set<String>.from(_state.playedTrackIds)..add(track.id);
    _state = _state.copyWith(playedTrackIds: Set.unmodifiable(updatedPlayed));
    notifyListeners();

    await _localStore.markAsPlayed(track.id);
    await _localStore.recordHistory(
      track: track,
      positionSeconds: position.inSeconds,
      durationSeconds: track.durationSeconds,
      completed: true,
    );
  }

  /// Toggles the `"Mark as played"` / `"Mark as unplayed"` state for [trackId].
  Future<void> toggleMarkPlayed(String trackId) async {
    if (trackId.isEmpty) return;
    final currentlyPlayed = _state.isTrackPlayed(trackId);
    await setTrackPlayed(trackId, !currentlyPlayed);
  }

  /// Explicitly marks or unmarks [trackId] as played and persists the override.
  Future<void> setTrackPlayed(String trackId, bool played) async {
    if (trackId.isEmpty) return;
    final updated = Set<String>.from(_state.playedTrackIds);
    if (played) {
      updated.add(trackId);
      await _localStore.markAsPlayed(trackId);
    } else {
      updated.remove(trackId);
      await _localStore.unmarkAsPlayed(trackId);
    }
    _state = _state.copyWith(playedTrackIds: Set.unmodifiable(updated));
    notifyListeners();
  }

  /// Restores session state from local storage immediately, then asynchronously checks
  /// if cloud has a newer timestamp from another device.
  ///
  /// Respects `isSessionDismissed` so cold start NEVER revives a dismissed mini-player.
  @visibleForTesting
  Future<void> restoreSession() => _restoreLastPlayedTrack();

  Future<void> _restoreLastPlayedTrack() async {
    // Load persisted played overrides & preferred playback speed
    final playedIds = await _localStore.getMarkedAsPlayedIds();
    final savedSpeed = _preferenceService.preferences.audioPlaybackSpeed
        .clamp(minPlaybackSpeed, maxPlaybackSpeed)
        .toDouble();
    final dismissed = await _localStore.isSessionDismissed();

    _state = _state.copyWith(
      playedTrackIds: Set.unmodifiable(playedIds),
      speed: savedSpeed,
      isSessionDismissed: dismissed,
    );

    if (dismissed) {
      _policy.dismissSession();
      _state = _state.copyWith(
        isMiniPlayerVisible: false,
        isSessionDismissed: true,
      );
      notifyListeners();
      return;
    }

    final stored = await _storageService.getLastPlaybackState();
    if (stored != null && _state.currentTrack == null && !_hasLocalSessionInteraction) {
      final restoredQueue = stored.queue.isNotEmpty ? stored.queue : [stored.track];
      final bounded = _boundQueueWindow(restoredQueue, stored.queueIndex);
      final entryIds = _generateEntryIds(bounded.tracks);
      _originalQueue = List<AudioTrack>.unmodifiable(bounded.tracks);
      _originalQueueEntryIds = List<String>.unmodifiable(entryIds);

      _state = _state.copyWith(
        currentTrack: stored.track,
        position: Duration(seconds: stored.positionSeconds),
        duration: Duration(seconds: stored.track.durationSeconds),
        queue: bounded.tracks,
        queueEntryIds: entryIds,
        queueIndex: bounded.startIndex,
        isMiniPlayerVisible: true, // Visible & docked on startup for 1-tap resume
        isSessionDismissed: false,
      );
      notifyListeners();
    } else {
      notifyListeners();
    }

    // Check cloud synchronization in background across devices
    _pullRemotePlayback(localUpdatedAt: stored?.updatedAt);
  }

  /// Checks the backend for newer playback progress from another device.
  ///
  /// Never overwrites an active, user-paused, or dismissed local session.
  Future<void> _pullRemotePlayback({DateTime? localUpdatedAt}) async {
    try {
      if (_state.isPlaying ||
          _hasLocalSessionInteraction ||
          _state.isSessionDismissed) {
        return;
      }

      final remote = await _syncService.pullPlayback();
      if (remote == null) return;

      // Re-check local interaction / dismissal after await
      if (_state.isPlaying ||
          _hasLocalSessionInteraction ||
          _state.isSessionDismissed) {
        return;
      }

      final shouldUpdate =
          localUpdatedAt == null || remote.updatedAt.isAfter(localUpdatedAt);

      if (shouldUpdate) {
        await _storageService.savePlaybackState(
          track: remote.track,
          positionSeconds: remote.positionSeconds,
          updatedAt: remote.updatedAt,
        );

        final entryIds = _generateEntryIds([remote.track]);
        _originalQueue = List<AudioTrack>.unmodifiable([remote.track]);
        _originalQueueEntryIds = List<String>.unmodifiable(entryIds);
        _engineNeedsReload = true;
        _state = _state.copyWith(
          currentTrack: remote.track,
          queue: [remote.track],
          queueEntryIds: entryIds,
          queueIndex: 0,
          position: Duration(seconds: remote.positionSeconds),
          duration: Duration(seconds: remote.durationSeconds),
          isMiniPlayerVisible: true,
        );
        notifyListeners();
      }
    } catch (e) {
      debugPrint('AudioPlayerController pullRemotePlayback non-blocking error: $e');
    }
  }

  /// Manually triggers a pull from the cloud (e.g. when opening the Audio Library screen or signing in).
  Future<void> syncWithCloud() async {
    if (AuthService.shared != null && !AuthService.shared!.canSync) return;
    final localUpdatedAt = await _storageService.getLastTrackUpdatedAt();
    await _pullRemotePlayback(localUpdatedAt: localUpdatedAt);
  }

  ({List<AudioTrack> tracks, int startIndex}) _boundQueueWindow(
    List<AudioTrack> tracks,
    int selectedIndex,
  ) {
    if (tracks.isEmpty) {
      return (tracks: const <AudioTrack>[], startIndex: -1);
    }
    final clampedIndex = selectedIndex.clamp(0, tracks.length - 1);
    if (tracks.length <= maxQueueSize) {
      return (
        tracks: List<AudioTrack>.unmodifiable(tracks),
        startIndex: clampedIndex,
      );
    }
    final maxWindowStart = tracks.length - maxQueueSize;
    final windowStart = min(max(0, clampedIndex - 50), maxWindowStart);
    final windowEnd = windowStart + maxQueueSize;
    return (
      tracks: List<AudioTrack>.unmodifiable(
        tracks.sublist(windowStart, windowEnd),
      ),
      startIndex: clampedIndex - windowStart,
    );
  }

  String _nextEntryId(String trackId) =>
      'qe_${++_queueEntryCounter}_$trackId';

  List<String> _generateEntryIds(List<AudioTrack> tracks) =>
      List<String>.unmodifiable(
        tracks.map((t) => _nextEntryId(t.id)),
      );

  /// Freezes a bounded queue (up to [maxQueueSize] = 200 tracks) from [tracks]
  /// centered around [startIndex] and begins playback.
  Future<void> playFromList(
    List<AudioTrack> tracks, {
    int startIndex = 0,
    int? resumePositionSec,
    bool keepVideoHandoff = false,
  }) async {
    if (tracks.isEmpty) return;

    final bounded = _boundQueueWindow(tracks, startIndex);
    var activeTracks = List<AudioTrack>.from(bounded.tracks);
    var activeEntryIds = _generateEntryIds(activeTracks).toList();
    var activeIndex = bounded.startIndex;

    _originalQueue = List<AudioTrack>.unmodifiable(activeTracks);
    _originalQueueEntryIds = List<String>.unmodifiable(activeEntryIds);

    if (_state.shuffleEnabled && activeTracks.length > 1) {
      final selectedTrack = activeTracks.removeAt(activeIndex);
      final selectedId = activeEntryIds.removeAt(activeIndex);
      _fisherYatesShufflePaired(activeTracks, activeEntryIds);
      activeTracks = [selectedTrack, ...activeTracks];
      activeEntryIds = [selectedId, ...activeEntryIds];
      activeIndex = 0;
    }

    await _playPreparedQueue(
      queue: List<AudioTrack>.unmodifiable(activeTracks),
      queueEntryIds: List<String>.unmodifiable(activeEntryIds),
      queueIndex: activeIndex,
      resumePositionSec: resumePositionSec,
      keepVideoHandoff: keepVideoHandoff,
    );
  }

  /// Plays the given [track], optionally with a surrounding [queue].
  Future<void> playTrack(
    AudioTrack track, {
    List<AudioTrack>? queue,
    int? resumePositionSec,
    bool fromLockScreen = false,
  }) async {
    final preserveHandoff = fromLockScreen && _state.videoHandoffState != null;
    if (preserveHandoff) {
      _policy.markHandoffTrackChanged();
    }

    final effectiveList = (queue != null && queue.isNotEmpty) ? queue : [track];
    final idx = effectiveList.indexWhere((t) => t.id == track.id);
    if (idx >= 0) {
      await playFromList(
        effectiveList,
        startIndex: idx,
        resumePositionSec: resumePositionSec,
        keepVideoHandoff: preserveHandoff,
      );
    } else {
      await playFromList(
        [track, ...effectiveList],
        startIndex: 0,
        resumePositionSec: resumePositionSec,
        keepVideoHandoff: preserveHandoff,
      );
    }
  }

  Future<void> _playPreparedQueue({
    required List<AudioTrack> queue,
    required List<String> queueEntryIds,
    required int queueIndex,
    int? resumePositionSec,
    bool keepVideoHandoff = false,
  }) async {
    if (queue.isEmpty || queueIndex < 0 || queueIndex >= queue.length) return;
    final track = queue[queueIndex];
    _hasLocalSessionInteraction = true;

    final generation = _policy.play(newSource: true);
    unawaited(_localStore.setSessionDismissed(false));

    // Resolve starting position
    int startPos = resumePositionSec ?? 0;
    if (resumePositionSec == null) {
      if (_state.isTrackPlayed(track.id)) {
        // Explicit replay of a completed track starts from 0:00
        startPos = 0;
      } else {
        startPos = await _storageService.getPosition(track.id);
        if (!_policy.permitsGeneration(generation)) return;
        if (track.durationSeconds > 0 &&
            isPositionCompleted(
              Duration(seconds: startPos),
              Duration(seconds: track.durationSeconds),
            )) {
          startPos = 0;
        }
      }
    }

    _state = _state.copyWith(
      status: AudioPlaybackStatus.loading,
      currentTrack: track,
      queue: queue,
      queueEntryIds: queueEntryIds,
      queueIndex: queueIndex,
      position: Duration(seconds: startPos),
      duration: Duration(seconds: track.durationSeconds),
      isMiniPlayerVisible: true,
      isSessionDismissed: false,
      clearError: true,
      videoHandoffState:
          keepVideoHandoff ? _policy.state.videoHandoffState : null,
      clearVideoHandoffState: !keepVideoHandoff,
    );
    notifyListeners();

    await _loadAndPlayTrack(
      track,
      generation: generation,
      startPosSec: startPos,
    );
  }

  Future<void> _loadAndPlayTrack(
    AudioTrack track, {
    required int generation,
    required int startPosSec,
  }) async {
    try {
      final dur = await _playbackService.loadTrack(
        track,
        initialPositionSec: startPosSec,
      );
      if (!_policy.permitsGeneration(generation)) {
        await _playbackService.pause();
        return;
      }

      _loadedTrackId = track.id;
      _engineNeedsReload = false;
      if (dur != null) {
        _state = _state.copyWith(duration: dur);
      }

      // Apply persisted speed
      if ((_state.speed - 1.0).abs() > 0.001) {
        await _playbackService.setSpeed(_state.speed);
        if (!_policy.permitsGeneration(generation)) {
          await _playbackService.pause();
          return;
        }
      }

      await _playbackService.play();
      if (!_policy.permitsGeneration(generation)) {
        await _playbackService.pause();
        return;
      }

      final now = _clock().toUtc();
      await _storageService.savePlaybackState(
        track: track,
        positionSeconds: startPosSec,
        queue: _state.queue,
        queueIndex: _state.queueIndex,
        updatedAt: now,
      );
      unawaited(_userSyncService.recordAudioHistory(
        trackId: track.id,
        positionSeconds: startPosSec,
        durationSeconds: track.durationSeconds,
        trackSnapshot: track.toJson(),
      ));
      unawaited(_userSyncService.recordAudioPlayhead(
        trackId: track.id,
        positionSeconds: startPosSec,
        durationSeconds: track.durationSeconds,
      ));
      unawaited(_syncService.pushPlayback(
        track: track,
        positionSeconds: startPosSec,
        durationSeconds: track.durationSeconds,
        force: true,
        updatedAt: now,
      ));
    } catch (e) {
      if (_policy.state.sourceGeneration == generation) {
        _state = _state.copyWith(
          status: AudioPlaybackStatus.error,
          errorMessage: errorMessageFrom(e),
        );
        notifyListeners();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Repeat, Shuffle & Queue Manipulation
  // ---------------------------------------------------------------------------

  void setRepeatMode(AudioRepeatMode mode) {
    if (_state.repeatMode == mode) return;
    _state = _state.copyWith(repeatMode: mode);
    notifyListeners();
  }

  void cycleRepeatMode() {
    switch (_state.repeatMode) {
      case AudioRepeatMode.off:
        setRepeatMode(AudioRepeatMode.all);
        break;
      case AudioRepeatMode.all:
        setRepeatMode(AudioRepeatMode.one);
        break;
      case AudioRepeatMode.one:
        setRepeatMode(AudioRepeatMode.off);
        break;
    }
  }

  void toggleShuffle() => setShuffleEnabled(!_state.shuffleEnabled);

  void setShuffleEnabled(bool enabled) {
    if (_state.shuffleEnabled == enabled) return;

    if (_state.queue.length <= 1) {
      _state = _state.copyWith(shuffleEnabled: enabled);
      notifyListeners();
      return;
    }

    if (enabled) {
      _originalQueue = List<AudioTrack>.unmodifiable(_state.queue);
      _originalQueueEntryIds = List<String>.unmodifiable(_state.queueEntryIds);

      final currentIdx = _state.queueIndex.clamp(0, _state.queue.length - 1);
      final restTracks = List<AudioTrack>.from(_state.queue);
      final restIds = List<String>.from(_state.queueEntryIds);
      final currentTrack = restTracks.removeAt(currentIdx);
      final currentId = restIds.removeAt(currentIdx);

      _fisherYatesShufflePaired(restTracks, restIds);

      _state = _state.copyWith(
        shuffleEnabled: true,
        queue: List<AudioTrack>.unmodifiable([currentTrack, ...restTracks]),
        queueEntryIds: List<String>.unmodifiable([currentId, ...restIds]),
        queueIndex: 0,
      );
      notifyListeners();
    } else {
      final activeEntryId = _state.currentQueueEntryId;
      final restoredTracks = _originalQueue.isNotEmpty
          ? _originalQueue
          : _state.queue;
      final restoredIds = _originalQueueEntryIds.isNotEmpty
          ? _originalQueueEntryIds
          : _state.queueEntryIds;

      int nextIndex = activeEntryId != null
          ? restoredIds.indexOf(activeEntryId)
          : -1;
      if (nextIndex < 0 && _state.currentTrack != null) {
        nextIndex =
            restoredTracks.indexWhere((t) => t.id == _state.currentTrack!.id);
      }
      if (nextIndex < 0) nextIndex = 0;

      _state = _state.copyWith(
        shuffleEnabled: false,
        queue: List<AudioTrack>.unmodifiable(restoredTracks),
        queueEntryIds: List<String>.unmodifiable(restoredIds),
        queueIndex: nextIndex.clamp(0, restoredTracks.length - 1),
      );
      notifyListeners();
    }
  }

  void _fisherYatesShufflePaired(
    List<AudioTrack> tracks,
    List<String> entryIds,
  ) {
    for (int i = tracks.length - 1; i > 0; i--) {
      final j = _random.nextInt(i + 1);
      final tmpT = tracks[i];
      tracks[i] = tracks[j];
      tracks[j] = tmpT;

      final tmpId = entryIds[i];
      entryIds[i] = entryIds[j];
      entryIds[j] = tmpId;
    }
  }

  /// Inserts [track] immediately after the currently playing track.
  Future<void> playNext(AudioTrack track) async {
    if (_state.queue.isEmpty) {
      await playFromList([track]);
      return;
    }

    final insertIdx = (_state.queueIndex + 1).clamp(0, _state.queue.length);
    final newEntryId = _nextEntryId(track.id);
    final nextQueue = List<AudioTrack>.from(_state.queue)..insert(insertIdx, track);
    final nextIds = List<String>.from(_state.queueEntryIds)
      ..insert(insertIdx, newEntryId);

    while (nextQueue.length > maxQueueSize) {
      nextQueue.removeLast();
      nextIds.removeLast();
    }

    if (_state.shuffleEnabled) {
      final origTracks = List<AudioTrack>.from(_originalQueue)..add(track);
      final origIds = List<String>.from(_originalQueueEntryIds)..add(newEntryId);
      if (origTracks.length > maxQueueSize) {
        origTracks.removeLast();
        origIds.removeLast();
      }
      _originalQueue = List<AudioTrack>.unmodifiable(origTracks);
      _originalQueueEntryIds = List<String>.unmodifiable(origIds);
    } else {
      _originalQueue = List<AudioTrack>.unmodifiable(nextQueue);
      _originalQueueEntryIds = List<String>.unmodifiable(nextIds);
    }

    _state = _state.copyWith(
      queue: List<AudioTrack>.unmodifiable(nextQueue),
      queueEntryIds: List<String>.unmodifiable(nextIds),
    );
    notifyListeners();
  }

  /// Appends [track] to the end of the active queue (respecting [maxQueueSize]).
  Future<void> addToQueue(AudioTrack track) async {
    if (_state.queue.isEmpty) {
      await playFromList([track]);
      return;
    }
    if (_state.queue.length >= maxQueueSize) return;

    final newEntryId = _nextEntryId(track.id);
    final nextQueue = List<AudioTrack>.unmodifiable([..._state.queue, track]);
    final nextIds = List<String>.unmodifiable([..._state.queueEntryIds, newEntryId]);

    if (_state.shuffleEnabled) {
      _originalQueue = List<AudioTrack>.unmodifiable([..._originalQueue, track]);
      _originalQueueEntryIds =
          List<String>.unmodifiable([..._originalQueueEntryIds, newEntryId]);
    } else {
      _originalQueue = nextQueue;
      _originalQueueEntryIds = nextIds;
    }

    _state = _state.copyWith(
      queue: nextQueue,
      queueEntryIds: nextIds,
    );
    notifyListeners();
  }

  /// Reorders the queue moving the item at [oldIndex] to [newIndex].
  ///
  /// Accepts standard `ReorderableListView` indices (where [newIndex] may be
  /// `queue.length` when dragging to the end) as well as clamped 0-based indices.
  void reorderQueue(int oldIndex, int newIndex) {
    final len = _state.queue.length;
    if (oldIndex < 0 || oldIndex >= len) return;

    int target = newIndex;
    if (target > oldIndex && target > len - 1) {
      target = len - 1;
    }
    target = target.clamp(0, len - 1);
    if (oldIndex == target) return;

    final activeEntryId = _state.currentQueueEntryId;
    final nextQueue = List<AudioTrack>.from(_state.queue);
    final nextIds = List<String>.from(_state.queueEntryIds);

    final movedTrack = nextQueue.removeAt(oldIndex);
    final movedId = nextIds.removeAt(oldIndex);
    nextQueue.insert(target, movedTrack);
    nextIds.insert(target, movedId);

    final updatedIndex =
        activeEntryId != null ? nextIds.indexOf(activeEntryId) : _state.queueIndex;

    if (!_state.shuffleEnabled) {
      _originalQueue = List<AudioTrack>.unmodifiable(nextQueue);
      _originalQueueEntryIds = List<String>.unmodifiable(nextIds);
    }

    _state = _state.copyWith(
      queue: List<AudioTrack>.unmodifiable(nextQueue),
      queueEntryIds: List<String>.unmodifiable(nextIds),
      queueIndex: updatedIndex >= 0 ? updatedIndex : 0,
    );
    notifyListeners();
  }

  /// Removes the entry at [index] from the queue.
  Future<void> removeFromQueue(int index) async {
    if (index < 0 || index >= _state.queue.length) return;

    final removedId = index < _state.queueEntryIds.length
        ? _state.queueEntryIds[index]
        : null;
    final wasActive = index == _state.queueIndex;

    final nextQueue = List<AudioTrack>.from(_state.queue)..removeAt(index);
    final nextIds = List<String>.from(_state.queueEntryIds)..removeAt(index);

    if (removedId != null && _originalQueueEntryIds.contains(removedId)) {
      final origIdx = _originalQueueEntryIds.indexOf(removedId);
      final origTracks = List<AudioTrack>.from(_originalQueue)..removeAt(origIdx);
      final origIds = List<String>.from(_originalQueueEntryIds)..removeAt(origIdx);
      _originalQueue = List<AudioTrack>.unmodifiable(origTracks);
      _originalQueueEntryIds = List<String>.unmodifiable(origIds);
    } else if (!_state.shuffleEnabled) {
      _originalQueue = List<AudioTrack>.unmodifiable(nextQueue);
      _originalQueueEntryIds = List<String>.unmodifiable(nextIds);
    }

    if (nextQueue.isEmpty) {
      await stopAndDismiss();
      return;
    }

    if (wasActive) {
      final nextIdx = index.clamp(0, nextQueue.length - 1);
      await _playPreparedQueue(
        queue: List<AudioTrack>.unmodifiable(nextQueue),
        queueEntryIds: List<String>.unmodifiable(nextIds),
        queueIndex: nextIdx,
      );
      return;
    }

    final adjustedIndex =
        index < _state.queueIndex ? _state.queueIndex - 1 : _state.queueIndex;
    _state = _state.copyWith(
      queue: List<AudioTrack>.unmodifiable(nextQueue),
      queueEntryIds: List<String>.unmodifiable(nextIds),
      queueIndex: adjustedIndex.clamp(0, nextQueue.length - 1),
    );
    notifyListeners();
  }

  /// Removes all upcoming tracks after the currently playing track.
  void clearUpNext() {
    if (_state.queue.isEmpty || _state.queueIndex < 0) return;
    final endExclusive = (_state.queueIndex + 1).clamp(0, _state.queue.length);
    final trimmedQueue =
        List<AudioTrack>.unmodifiable(_state.queue.sublist(0, endExclusive));
    final trimmedIds =
        List<String>.unmodifiable(_state.queueEntryIds.sublist(0, endExclusive));
    _originalQueue = trimmedQueue;
    _originalQueueEntryIds = trimmedIds;
    _state = _state.copyWith(
      queue: trimmedQueue,
      queueEntryIds: trimmedIds,
    );
    notifyListeners();
  }

  // ---------------------------------------------------------------------------
  // Transport & Error Mapping
  // ---------------------------------------------------------------------------

  /// Maps a playback [exception] to a user-facing message, distinguishing
  /// access denials, webpages-instead-of-audio, CORS, network and 404 cases.
  @visibleForTesting
  static String errorMessageFrom(Object exception) {
    final errorStr = exception.toString().toLowerCase();
    if (errorStr.contains('http 403') || errorStr.contains('403 forbidden')) {
      return 'Access denied (403). This audio source may not allow direct streaming.';
    }
    if (errorStr.contains('html') ||
        errorStr.contains('text/html') ||
        errorStr.contains('unsupported') ||
        errorStr.contains('not a valid audio') ||
        errorStr.contains('parser') ||
        errorStr.contains('source error')) {
      return 'Received a webpage instead of audio. The source URL may be a player page, not a direct audio file.';
    }
    if (errorStr.contains('cors') ||
        errorStr.contains('cross-origin') ||
        errorStr.contains('access-control-allow-origin')) {
      return 'Blocked by CORS policy. This audio source does not allow playback from this app.';
    }
    if (errorStr.contains('network') ||
        errorStr.contains('connection') ||
        errorStr.contains('timeout') ||
        errorStr.contains('socket') ||
        errorStr.contains('dns') ||
        errorStr.contains('http 0')) {
      return 'Network error. Please check your internet connection and try again.';
    }
    if (errorStr.contains('404') || errorStr.contains('not found')) {
      return 'Audio file not found (404). The source may have been moved or removed.';
    }
    if (errorStr.contains('401') || errorStr.contains('unauthorized')) {
      return 'Authentication required. This audio source needs valid credentials.';
    }
    return 'Unable to stream audio: ${exception.toString().split('\n').first}';
  }

  /// Toggles between play and pause.
  /// Correctly handles restored session tracks, loading cancellation, or error recovery.
  Future<void> togglePlayPause() async {
    if (_state.isPlaying || _state.isLoading) {
      await pause();
    } else {
      await play();
    }
  }

  /// Resumes or reloads the current track if one exists.
  Future<void> play() async {
    final track = _state.currentTrack;
    if (track == null) return;
    _hasLocalSessionInteraction = true;
    unawaited(_localStore.setSessionDismissed(false));

    if (_state.status == AudioPlaybackStatus.completed) {
      final generation = _policy.play(newSource: false);
      await seek(Duration.zero);
      if (!_policy.permitsGeneration(generation)) return;
      await _playbackService.play();
      return;
    }

    if (_engineNeedsReload ||
        _loadedTrackId != track.id ||
        _state.status == AudioPlaybackStatus.error ||
        _playbackService.playerState.processingState == ProcessingState.idle) {
      final generation = _policy.play(newSource: true);
      _state = _state.copyWith(
        status: AudioPlaybackStatus.loading,
        isMiniPlayerVisible: true,
        isSessionDismissed: false,
        clearError: true,
      );
      notifyListeners();
      await _loadAndPlayTrack(
        track,
        generation: generation,
        startPosSec: _state.position.inSeconds,
      );
      return;
    }

    final generation = _policy.play(newSource: false);
    if (!_policy.permitsGeneration(generation)) return;
    await _playbackService.play();
  }

  /// Pauses playback and cancels any in-flight track load so audio never
  /// autoplays once a stream finishes loading.
  Future<void> pause({bool fromLockScreen = false}) async {
    _hasLocalSessionInteraction = true;
    if (fromLockScreen && _state.videoHandoffState != null) {
      _policy.markHandoffPausedOnLockScreen();
    }
    _policy.pause();

    final shouldEmitPause = _state.isPlaying || _state.isLoading;
    if (shouldEmitPause || _policy.state.videoHandoffState != _state.videoHandoffState) {
      _state = _state.copyWith(
        status: shouldEmitPause ? AudioPlaybackStatus.paused : _state.status,
        videoHandoffState: _policy.state.videoHandoffState,
      );
      notifyListeners();
    }

    await _playbackService.pause();
    if (_state.currentTrack != null) {
      await flushPlayback();
    }
  }

  /// Jumps to a specific duration.
  Future<void> seek(Duration position) async {
    final clamped = position < Duration.zero
        ? Duration.zero
        : (_state.duration > Duration.zero && position > _state.duration
            ? _state.duration
            : position);
    _state = _state.copyWith(position: clamped);
    notifyListeners();
    await _playbackService.seek(clamped);
    await flushPlayback();
  }

  /// Immediately flushes the current playhead position to local disk and cloud.
  Future<void> flushPlayback() async {
    final track = _state.currentTrack;
    if (track == null) return;

    final pos = _state.position.inSeconds;
    final now = _clock().toUtc();

    await _storageService.savePlaybackState(
      track: track,
      positionSeconds: pos,
      queue: _state.queue,
      queueIndex: _state.queueIndex,
      updatedAt: now,
    );

    unawaited(_userSyncService.recordAudioPlayhead(
      trackId: track.id,
      positionSeconds: pos,
      durationSeconds: track.durationSeconds,
    ));

    unawaited(_syncService.pushPlayback(
      track: track,
      positionSeconds: pos,
      durationSeconds: track.durationSeconds,
      force: true,
      updatedAt: now,
    ));
  }

  /// Jumps forward or backward by [secondsDelta] (e.g. -10 or +30).
  Future<void> seekRelative(int secondsDelta) async {
    final maxMs = _state.duration.inMilliseconds > 0
        ? _state.duration.inMilliseconds
        : ((_state.currentTrack?.durationSeconds ?? 0) * 1000);
    final targetMs = (_state.position.inMilliseconds + (secondsDelta * 1000))
        .clamp(0, maxMs > 0 ? maxMs : 0);
    await seek(Duration(milliseconds: targetMs));
  }

  /// Cycles between standard playback speeds: 1.0 -> 1.25 -> 1.5 -> 1.75 -> 2.0 -> 0.75 -> 1.0
  Future<void> cyclePlaybackSpeed() async {
    final current = _state.speed;
    double nextSpeed;
    if (current < 1.0) {
      nextSpeed = 1.0;
    } else if (current < 1.25) {
      nextSpeed = 1.25;
    } else if (current < 1.5) {
      nextSpeed = 1.5;
    } else if (current < 1.75) {
      nextSpeed = 1.75;
    } else if (current < 2.0) {
      nextSpeed = 2.0;
    } else {
      nextSpeed = 0.75;
    }
    await setPlaybackSpeed(nextSpeed);
  }

  /// Sets playback speed (`0.75x`..`2.0x`) and persists it via [UserPreferenceService].
  Future<void> setPlaybackSpeed(double speed) async {
    final clamped =
        speed.clamp(minPlaybackSpeed, maxPlaybackSpeed).toDouble();
    _state = _state.copyWith(speed: clamped);
    notifyListeners();
    await _playbackService.setSpeed(clamped);
    unawaited(_preferenceService.setAudioPlaybackSpeed(clamped));
  }

  // ---------------------------------------------------------------------------
  // Wall-Clock Sleep Timer
  // ---------------------------------------------------------------------------

  /// Sets a wall-clock sleep timer in minutes (`15`, `30`, `45`, `60`, or `null`
  /// to cancel), or enables [stopAtEndOfTrack] bound to the current `queueEntryId`.
  void setSleepTimer(int? minutes, {bool stopAtEndOfTrack = false}) {
    _sleepTimer?.cancel();
    _sleepTimer = null;

    if (stopAtEndOfTrack) {
      _state = _state.copyWith(
        clearSleepTimer: true,
        stopAtEndOfTrack: true,
        sleepTimerBoundQueueEntryId: _state.currentQueueEntryId,
      );
      notifyListeners();
      return;
    }

    if (minutes == null || minutes <= 0) {
      _state = _state.copyWith(
        clearSleepTimer: true,
        stopAtEndOfTrack: false,
      );
      notifyListeners();
      return;
    }

    final deadline = _clock().toUtc().add(Duration(minutes: minutes));
    final remaining = deadline.difference(_clock().toUtc()).inSeconds;
    _state = _state.copyWith(
      sleepTimerRemainingSeconds: remaining > 0 ? remaining : 0,
      sleepTimerDeadlineUtc: deadline,
      stopAtEndOfTrack: false,
    );
    notifyListeners();

    _sleepTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      checkSleepTimerNow();
    });
  }

  /// Evaluates the wall-clock sleep timer against [_clock].
  @visibleForTesting
  void checkSleepTimerNow() {
    final deadline = _state.sleepTimerDeadlineUtc;
    if (deadline == null) return;
    final remaining = deadline.difference(_clock().toUtc()).inSeconds;
    if (remaining <= 0) {
      _sleepTimer?.cancel();
      _sleepTimer = null;
      if (_state.videoHandoffState != null) {
        _policy.markHandoffInvalidatedBySleepTimer();
      }
      _state = _state.copyWith(
        clearSleepTimer: true,
        videoHandoffState: _policy.state.videoHandoffState,
      );
      notifyListeners();
      unawaited(pause());
    } else if (remaining != _state.sleepTimerRemainingSeconds) {
      _state = _state.copyWith(sleepTimerRemainingSeconds: remaining);
      notifyListeners();
    }
  }

  // ---------------------------------------------------------------------------
  // Queue Navigation (Next / Previous)
  // ---------------------------------------------------------------------------

  /// Advances to the next track in queue, respecting [AudioRepeatMode.all].
  Future<void> skipNext({bool fromLockScreen = false}) async {
    if (_state.queue.isEmpty) return;

    int nextIdx = _state.queueIndex + 1;
    if (nextIdx >= _state.queue.length) {
      if (_state.repeatMode == AudioRepeatMode.all) {
        nextIdx = 0;
      } else {
        return;
      }
    }

    if (fromLockScreen && _state.videoHandoffState != null) {
      _policy.markHandoffTrackChanged();
    }

    await _playPreparedQueue(
      queue: _state.queue,
      queueEntryIds: _state.queueEntryIds,
      queueIndex: nextIdx,
      keepVideoHandoff: fromLockScreen && _state.videoHandoffState != null,
    );
  }

  /// Goes to previous track in queue or restarts current track.
  Future<void> skipPrevious({bool fromLockScreen = false}) async {
    if (_state.position.inSeconds > 5) {
      await seek(Duration.zero);
      return;
    }
    if (_state.queue.isEmpty) return;

    int prevIdx = _state.queueIndex - 1;
    if (prevIdx < 0) {
      if (_state.repeatMode == AudioRepeatMode.all) {
        prevIdx = _state.queue.length - 1;
      } else {
        await seek(Duration.zero);
        return;
      }
    }

    if (fromLockScreen && _state.videoHandoffState != null) {
      _policy.markHandoffTrackChanged();
    }

    await _playPreparedQueue(
      queue: _state.queue,
      queueEntryIds: _state.queueEntryIds,
      queueIndex: prevIdx,
      keepVideoHandoff: fromLockScreen && _state.videoHandoffState != null,
    );
  }

  // ---------------------------------------------------------------------------
  // Stop & Dismiss
  // ---------------------------------------------------------------------------

  /// Stops playback, flushes progress, clears timers/handoff, hides the
  /// mini-player, and persists the dismissed marker so cold start never
  /// revives a dismissed session.
  Future<void> stopAndDismiss() async {
    _hasLocalSessionInteraction = true;
    _positionSaveDebounce?.cancel();
    _sleepTimer?.cancel();
    _sleepTimer = null;

    if (_state.currentTrack != null) {
      await flushPlayback();
    }

    _policy.dismissSession();
    await _playbackService.stop();
    await _localStore.setSessionDismissed(true);

    _loadedTrackId = null;
    _engineNeedsReload = true;
    _state = _state.copyWith(
      status: AudioPlaybackStatus.idle,
      isMiniPlayerVisible: false,
      isSessionDismissed: true,
      clearSleepTimer: true,
      clearVideoHandoffState: true,
      clearError: true,
    );
    notifyListeners();
  }

  /// Legacy alias for [stopAndDismiss], invoked when dismissing the mini-player.
  void dismissMiniPlayer() {
    unawaited(stopAndDismiss());
  }

  // ---------------------------------------------------------------------------
  // Screen-Off Video <-> Audio Handoff
  // ---------------------------------------------------------------------------

  /// Starts background audio playback handed off synchronously from
  /// `VideoPlayerScreen` when the screen turns off or the app is backgrounded.
  Future<void> startVideoBackgroundHandoff({
    required AudioTrack track,
    required String videoId,
    required Duration initialPosition,
    int? alignmentOffsetSeconds,
  }) async {
    _hasLocalSessionInteraction = true;
    final maxSec = track.durationSeconds > 0 ? track.durationSeconds : 86400;
    final clampedSec = initialPosition.inSeconds.clamp(0, maxSec);
    final handoff = VideoAudioHandoffState(
      videoId: videoId,
      trackId: track.id,
      alignmentOffsetSeconds: alignmentOffsetSeconds,
      wasPlayingOnPause: true,
    );

    final generation = _policy.beginVideoHandoff(handoff);
    unawaited(_localStore.setSessionDismissed(false));

    final entryIds = _generateEntryIds([track]);
    _originalQueue = List<AudioTrack>.unmodifiable([track]);
    _originalQueueEntryIds = entryIds;

    _state = _state.copyWith(
      status: AudioPlaybackStatus.loading,
      currentTrack: track,
      queue: List<AudioTrack>.unmodifiable([track]),
      queueEntryIds: entryIds,
      queueIndex: 0,
      position: Duration(seconds: clampedSec),
      duration: Duration(seconds: track.durationSeconds),
      isMiniPlayerVisible: true,
      isSessionDismissed: false,
      videoHandoffState: handoff,
      clearError: true,
    );
    notifyListeners();

    await _loadAndPlayTrack(
      track,
      generation: generation,
      startPosSec: clampedSec,
    );
  }

  /// Completes an active Screen-Off Video <-> Audio handoff when the user
  /// returns to the foreground.
  ///
  /// - If the user skipped to another track from the lock screen, keeps audio
  ///   playing and reports `trackChangedDuringBackground: true` so video does
  ///   not yank the user back.
  /// - Otherwise pauses audio and returns the latest position and whether
  ///   video should resume (false if paused on lock screen or sleep timer fired).
  Future<VideoHandoffCompletion?> completeVideoBackgroundHandoff({
    String? expectedVideoId,
  }) async {
    final handoff = _state.videoHandoffState;
    if (handoff == null) return null;
    if (expectedVideoId != null && handoff.videoId != expectedVideoId) {
      return null;
    }

    final trackChanged = handoff.trackChangedDuringBackground ||
        _state.currentTrack?.id != handoff.trackId;
    final wasPlaying = !handoff.pausedOnLockScreen &&
        !handoff.invalidatedBySleepTimer &&
        (_state.isPlaying || _policy.state.wantsPlayback);
    final audioPos = _state.position;

    _policy.clearVideoHandoff();
    _state = _state.copyWith(clearVideoHandoffState: true);
    notifyListeners();

    if (!trackChanged) {
      await pause();
    }

    return VideoHandoffCompletion(
      audioPosition: audioPos,
      wasAudioPlaying: wasPlaying,
      trackChangedDuringBackground: trackChanged,
      alignmentOffsetSeconds: handoff.alignmentOffsetSeconds,
    );
  }

  // ---------------------------------------------------------------------------
  // Completion & Internal Timers
  // ---------------------------------------------------------------------------

  void _onTrackCompleted() {
    final currentTrack = _state.currentTrack;
    if (currentTrack != null) {
      unawaited(
        _markTrackCompletedInternal(
          currentTrack,
          position: _state.duration.inMilliseconds > 0
              ? _state.duration
              : Duration(seconds: currentTrack.durationSeconds),
        ),
      );
    }

    // If stopAtEndOfTrack is enabled (bound to current queueEntryId), pause and clear.
    if (_state.stopAtEndOfTrack) {
      final boundId = _state.sleepTimerBoundQueueEntryId;
      if (boundId == null || boundId == _state.currentQueueEntryId) {
        if (_state.videoHandoffState != null) {
          _policy.markHandoffInvalidatedBySleepTimer();
        }
        _state = _state.copyWith(
          clearSleepTimer: true,
          stopAtEndOfTrack: false,
          videoHandoffState: _policy.state.videoHandoffState,
        );
        notifyListeners();
        unawaited(pause());
        return;
      }
    }

    // Repeat One: loop current track from 0:00
    if (_state.repeatMode == AudioRepeatMode.one && currentTrack != null) {
      unawaited(_restartCurrentTrack());
      return;
    }

    // Auto-advance to next track (or wrap on Repeat All)
    if (_state.queue.isNotEmpty) {
      if (_state.queueIndex < _state.queue.length - 1 ||
          _state.repeatMode == AudioRepeatMode.all) {
        unawaited(skipNext());
        return;
      }
    }

    // End of queue with repeat off: pause cleanly
    _policy.pause();
    _state = _state.copyWith(status: AudioPlaybackStatus.paused);
    notifyListeners();
  }

  Future<void> _restartCurrentTrack() async {
    final generation = _policy.play(newSource: false);
    await seek(Duration.zero);
    if (!_policy.permitsGeneration(generation)) return;
    await _playbackService.play();
  }

  void _schedulePositionSave() {
    if (_state.currentTrack == null) return;
    _positionSaveDebounce?.cancel();
    _positionSaveDebounce = Timer(const Duration(seconds: 3), () {
      final track = _state.currentTrack;
      if (track != null) {
        final pos = _state.position.inSeconds;
        unawaited(_storageService.savePosition(track.id, pos));
        unawaited(_userSyncService.recordAudioPlayhead(
          trackId: track.id,
          positionSeconds: pos,
          durationSeconds: track.durationSeconds,
        ));
        unawaited(_syncService.pushPlayback(
          track: track,
          positionSeconds: pos,
          durationSeconds: track.durationSeconds,
        ));
      }
    });
  }

  @override
  void dispose() {
    _focusRegistry.removeFocusListener(_onFocusEvent);
    _posSub?.cancel();
    _durSub?.cancel();
    _bufSub?.cancel();
    _stateSub?.cancel();
    _speedSub?.cancel();
    _errorSub?.cancel();
    _positionSaveDebounce?.cancel();
    _sleepTimer?.cancel();
    _playbackService.dispose();
    super.dispose();
  }
}

import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';
import '../../../core/analytics/analytics_service.dart';
import '../../../core/services/user_sync_service.dart';
import '../../auth/auth_service.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';
import '../services/audio_playback_service.dart';
import '../services/audio_storage_service.dart';
import '../services/audio_sync_service.dart';

/// Snapshot of an active video-to-audio background handoff.
@immutable
class VideoAudioHandoffState {
  final String videoId;
  final String audioTrackId;

  const VideoAudioHandoffState({
    required this.videoId,
    required this.audioTrackId,
  });
}

/// Result returned when returning from a background video-to-audio handoff.
@immutable
class VideoHandoffCompletion {
  final int targetVideoPositionSeconds;
  final bool wasAudioPlaying;
  final bool trackChangedDuringBackground;

  const VideoHandoffCompletion({
    required this.targetVideoPositionSeconds,
    required this.wasAudioPlaying,
    required this.trackChangedDuringBackground,
  });
}

/// Top-level audio player controller adhering to the project's Architecture Standard:
/// - Single derived immutable state broadcast via [ChangeNotifier].
/// - Consumers read [controller.state.field], never scattered internals.
class AudioPlayerController extends ChangeNotifier {
  static final AudioPlayerController instance = AudioPlayerController();

  final AudioPlaybackService _playbackService;
  final AudioStorageService _storageService;
  final AudioSyncService _syncService;
  final UserSyncService _userSync;

  AudioPlayerState _state = const AudioPlayerState();
  AudioPlayerState get state => _state;

  /// Optional external hooks (used by `BibleAudioController`) so chapter-based
  /// streams can handle next/previous/completion without preloading 1,189 tracks.
  Future<bool> Function(AudioTrack completedTrack)? onTrackCompletedOverride;
  Future<bool> Function(AudioTrack currentTrack)? onSkipNextOverride;
  Future<bool> Function(AudioTrack currentTrack)? onSkipPreviousOverride;
  bool? Function(AudioTrack currentTrack)? hasNextOverride;
  bool? Function(AudioTrack currentTrack)? hasPreviousOverride;

  bool get canSkipNext {
    final track = _state.currentTrack;
    if (track != null && hasNextOverride != null) {
      final override = hasNextOverride!(track);
      if (override != null) return override;
    }
    return _state.queueIndex >= 0 &&
        _state.queueIndex < _state.queue.length - 1;
  }

  bool get canSkipPrevious {
    final track = _state.currentTrack;
    if (track != null && hasPreviousOverride != null) {
      final override = hasPreviousOverride!(track);
      if (override != null) return override;
    }
    return _state.queueIndex > 0 || _state.position.inSeconds > 5;
  }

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
  int _currentPlayRequestId = 0;
  String? _loadedTrackId;
  bool _engineNeedsReload = false;
  VideoAudioHandoffState? _activeVideoHandoff;
  VideoAudioHandoffState? get activeVideoHandoff => _activeVideoHandoff;

  AudioPlayerController({
    AudioPlaybackService? playbackService,
    AudioStorageService? storageService,
    AudioSyncService? syncService,
    UserSyncService? userSyncService,
  })  : _userSync = userSyncService ?? UserSyncService.instance,
        _playbackService = playbackService ?? AudioPlaybackService(),
        _storageService = storageService ?? AudioStorageService(),
        _syncService = syncService ?? AudioSyncService.instance {
    _initStreams();
    _userSync.addListener(_onUserStateChanged);
    _restoreLastPlayedTrack();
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

      // Throttled persistence: save periodically during active playback (every 5 seconds)
      final now = DateTime.now();
      if (_state.isPlaying &&
          pos.inSeconds != _lastSavedPositionSec &&
          (_lastPositionSaveTime == null ||
              now.difference(_lastPositionSaveTime!).inSeconds >= 5)) {
        final track = _state.currentTrack;
        if (track != null) {
          _lastPositionSaveTime = now;
          _lastSavedPositionSec = pos.inSeconds;
          _storageService.savePosition(track.id, pos.inSeconds);
          _syncService.pushPlayback(
            track: track,
            positionSeconds: pos.inSeconds,
            durationSeconds: track.durationSeconds,
          );
        }
      }

      if (_state.currentTrack != null) {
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
        newStatus = AudioPlaybackStatus.loading;
      } else if (ps.processingState == ProcessingState.completed) {
        newStatus = AudioPlaybackStatus.completed;
        justCompleted = prevStatus != AudioPlaybackStatus.completed;
      } else if (ps.playing) {
        newStatus = AudioPlaybackStatus.playing;
      } else if (ps.processingState == ProcessingState.idle &&
          _state.currentTrack == null) {
        newStatus = AudioPlaybackStatus.idle;
      } else {
        newStatus = AudioPlaybackStatus.paused;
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

  /// Restores session state from local storage immediately, then asynchronously checks
  /// if cloud has a newer timestamp from another device.
  Future<void> _restoreLastPlayedTrack() async {
    final requestId = _currentPlayRequestId;
    final stored = await _storageService.getLastPlaybackState();
    if (requestId != _currentPlayRequestId) return;
    if (stored != null && _state.currentTrack == null) {
      _state = _state.copyWith(
        currentTrack: stored.track,
        position: Duration(seconds: stored.positionSeconds),
        duration: Duration(seconds: stored.track.durationSeconds),
        queue: stored.queue,
        queueIndex: stored.queueIndex,
        isMiniPlayerVisible: true, // Visible & docked on startup for 1-tap resume
      );
      notifyListeners();
    }

    // Check cloud synchronization in background across devices
    final updatedAt = stored?.updatedAt ?? await _storageService.getLastTrackUpdatedAt();
    if (requestId != _currentPlayRequestId) return;
    if (_userSync.hasFreshRemoteState) {
      unawaited(_applySyncedPlayback(updatedAt));
    }
  }

  void _onUserStateChanged() {
    if (!_userSync.hasFreshRemoteState) return;
    unawaited(_applySyncedPlayback());
  }

  Future<void> _applySyncedPlayback([DateTime? localUpdatedAt]) async {
    final sync = _userSync;
    if (!sync.hasFreshRemoteState ||
        sync.pendingOps.containsKey('audio_playback:audio')) {
      return;
    }
    final state = sync.remoteState;
    if (state == null || !state.containsKey('audioPlayback')) return;
    final requestId = _currentPlayRequestId;
    final remote = AudioSyncService.parsePlayback(state['audioPlayback']);
    if (remote == null) return;
    localUpdatedAt ??= await _storageService.getLastTrackUpdatedAt();
    if (!identical(state, sync.remoteState) ||
        sync.pendingOps.containsKey('audio_playback:audio')) {
      return;
    }
    await _applyRemotePlayback(remote, localUpdatedAt, requestId);
  }

  /// Checks the backend for newer playback progress from another device.
  Future<void> _pullRemotePlayback({DateTime? localUpdatedAt}) async {
    try {
      final requestId = _currentPlayRequestId;
      final remote = await _syncService.pullPlayback();
      await _applyRemotePlayback(remote, localUpdatedAt, requestId);
    } catch (e) {
      debugPrint('AudioPlayerController pullRemotePlayback non-blocking error: $e');
    }
  }

  Future<void> _applyRemotePlayback(
    RemotePlaybackRecord? remote, DateTime? localUpdatedAt, int requestId,
  ) async {
    try {
      if (remote == null || requestId != _currentPlayRequestId) return;

      // Only update if remote state is newer than our local state,
      // and we are not currently playing a different track.
      final shouldUpdate = localUpdatedAt == null ||
          remote.updatedAt.isAfter(localUpdatedAt);

      if (shouldUpdate &&
          !_state.isPlaying &&
          _state.status != AudioPlaybackStatus.loading) {
        await _storageService.savePlaybackState(
          track: remote.track,
          positionSeconds: remote.positionSeconds,
          queue: [remote.track],
          queueIndex: 0,
          updatedAt: remote.updatedAt,
        );
        if (requestId != _currentPlayRequestId) return;

        _engineNeedsReload = true;
        _state = _state.copyWith(
          currentTrack: remote.track,
          queue: [remote.track],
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
    if (_userSync.hasFreshRemoteState &&
        _userSync.remoteState!.containsKey('audioPlayback')) {
      await _applySyncedPlayback();
      return;
    }
    final localUpdatedAt = await _storageService.getLastTrackUpdatedAt();
    await _pullRemotePlayback(localUpdatedAt: localUpdatedAt);
  }

  /// Plays the given [track], optionally with a surrounding [queue].
  Future<void> playTrack(
    AudioTrack track, {
    List<AudioTrack>? queue,
    int? resumePositionSec,
    bool isVideoHandoff = false,
  }) async {
    AnalyticsService.instance.trackFeatureAction(
      'audio_sermons',
      'audio_play',
      metadata: {'trackId': track.id, 'seriesId': track.seriesId},
    );
    if (!isVideoHandoff) {
      _activeVideoHandoff = null;
    }
    final requestId = ++_currentPlayRequestId;
    final effectiveQueue = queue ?? [track];
    final queueIdx = effectiveQueue.indexWhere((t) => t.id == track.id);

    // Check if we have a saved resume position unless caller explicitly specified one
    int startPos;
    if (resumePositionSec != null) {
      startPos = resumePositionSec < 0 ? 0 : resumePositionSec;
    } else {
      startPos = await _storageService.getPosition(track.id);
      if (requestId != _currentPlayRequestId) return;
    }
    // If position is near the end, start from beginning
    if (track.durationSeconds > 5 && startPos >= track.durationSeconds - 5) {
      startPos = 0;
    }

    _state = _state.copyWith(
      status: AudioPlaybackStatus.loading,
      currentTrack: track,
      queue: effectiveQueue,
      queueIndex: queueIdx >= 0 ? queueIdx : 0,
      position: Duration(seconds: startPos),
      duration: Duration(seconds: track.durationSeconds),
      isMiniPlayerVisible: true,
      clearError: true,
    );
    notifyListeners();

    try {
      final dur = await _playbackService.loadTrack(
        track,
        initialPositionSec: startPos,
      );
      if (requestId != _currentPlayRequestId) return;
      _loadedTrackId = track.id;
      _engineNeedsReload = false;
      if (dur != null) {
        _state = _state.copyWith(duration: dur);
      }
      // Persist at startup while the engine's play future is still pending.
      await Future.wait<void>(
        [_playbackService.play(), flushPlayback()],
        eagerError: true,
      );
    } catch (e) {
      if (requestId == _currentPlayRequestId) {
        if (isVideoHandoff) {
          _activeVideoHandoff = null;
        }
        _state = _state.copyWith(
          status: AudioPlaybackStatus.error,
          errorMessage: errorMessageFrom(e),
        );
        notifyListeners();
      }
    }
  }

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
        errorStr.contains('not a valid audio')) {
      return 'Received a webpage instead of audio. The source URL may be a player page, not a direct audio file.';
    }
    if (errorStr.contains('source error') ||
        errorStr.contains('unsupported') ||
        errorStr.contains('parser')) {
      return 'Unable to play this audio source. Please check your connection and try again.';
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
  /// Correctly handles restored session tracks or error recovery where just_audio has not loaded the source yet.
  Future<void> togglePlayPause() async {
    if (_state.isPlaying) {
      await _playbackService.pause();
      await flushPlayback();
    } else {
      if (_state.currentTrack != null) {
        if (_state.status == AudioPlaybackStatus.completed) {
          await seek(Duration.zero);
          await _playbackService.play();
        } else if (_engineNeedsReload ||
            _loadedTrackId != _state.currentTrack!.id ||
            _state.status == AudioPlaybackStatus.error ||
            _playbackService.playerState.processingState == ProcessingState.idle) {
          // Fresh session launch, cloud-synced track/position, or error retry: reload track into just_audio!
          await playTrack(
            _state.currentTrack!,
            queue: _state.queue.isNotEmpty ? _state.queue : [_state.currentTrack!],
            resumePositionSec: _state.position.inSeconds,
          );
        } else {
          await _playbackService.play();
        }
      }
    }
  }

  /// Pauses playback if currently playing or cancels an in-flight load.
  Future<void> pause() async {
    if (_state.status == AudioPlaybackStatus.loading) {
      _currentPlayRequestId++;
      _state = _state.copyWith(status: AudioPlaybackStatus.paused);
      notifyListeners();
      await _playbackService.pause();
      await flushPlayback();
      return;
    }
    if (_state.isPlaying) {
      await _playbackService.pause();
      await flushPlayback();
    }
  }

  /// Jumps to a specific duration.
  Future<void> seek(Duration position) async {
    _state = _state.copyWith(position: position);
    notifyListeners();
    await _playbackService.seek(position);
    await flushPlayback();
  }

  /// Immediately flushes the current playhead position to local disk and cloud.
  /// Call this when pausing, seeking, or when the app lifecycle changes (background/exit).
  Future<void> flushPlayback() async {
    final track = _state.currentTrack;
    if (track == null) return;

    final pos = _state.position.inSeconds;
    final now = DateTime.now().toUtc();

    await _storageService.savePlaybackState(
      track: track,
      positionSeconds: pos,
      queue: _state.queue,
      queueIndex: _state.queueIndex,
      updatedAt: now,
    );

    await _syncService.pushPlayback(
      track: track,
      positionSeconds: pos,
      durationSeconds: track.durationSeconds,
      force: true,
      updatedAt: now,
    );
  }

  /// Jumps forward or backward by [secondsDelta] (e.g. -10 or +30).
  Future<void> seekRelative(int secondsDelta) async {
    final targetMs =
        (_state.position.inMilliseconds + (secondsDelta * 1000)).clamp(
      0,
      _state.duration.inMilliseconds,
    );
    await seek(Duration(milliseconds: targetMs));
  }

  /// Cycles between common playback speeds: 1.0 -> 1.2 -> 1.5 -> 2.0 -> 0.8 -> 1.0
  Future<void> cyclePlaybackSpeed() async {
    final current = _state.speed;
    double nextSpeed;
    if (current == 1.0) {
      nextSpeed = 1.2;
    } else if (current == 1.2) {
      nextSpeed = 1.5;
    } else if (current == 1.5) {
      nextSpeed = 2.0;
    } else if (current == 2.0) {
      nextSpeed = 0.8;
    } else {
      nextSpeed = 1.0;
    }
    await setPlaybackSpeed(nextSpeed);
  }

  Future<void> setPlaybackSpeed(double speed) async {
    _state = _state.copyWith(speed: speed);
    notifyListeners();
    await _playbackService.setSpeed(speed);
  }

  /// Sets a sleep timer in minutes (e.g. 15, 30, 45, 60, or null to cancel),
  /// or enables [stopAtEndOfTrack].
  void setSleepTimer(int? minutes, {bool stopAtEndOfTrack = false}) {
    _sleepTimer?.cancel();
    if (stopAtEndOfTrack) {
      _state = _state.copyWith(
        clearSleepTimer: true,
        stopAtEndOfTrack: true,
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

    int remainingSeconds = minutes * 60;
    _state = _state.copyWith(
      sleepTimerRemainingSeconds: remainingSeconds,
      stopAtEndOfTrack: false,
    );
    notifyListeners();

    _sleepTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      remainingSeconds--;
      if (remainingSeconds <= 0) {
        timer.cancel();
        _state = _state.copyWith(clearSleepTimer: true);
        notifyListeners();
        unawaited(pause());
      } else {
        _state = _state.copyWith(sleepTimerRemainingSeconds: remainingSeconds);
        notifyListeners();
      }
    });
  }

  /// Advances to next track in queue.
  Future<void> skipNext() async {
    final track = _state.currentTrack;
    if (track != null && onSkipNextOverride != null) {
      if (await onSkipNextOverride!(track)) return;
    }
    if (_state.queue.isEmpty) return;
    final nextIdx = _state.queueIndex + 1;
    if (nextIdx < _state.queue.length) {
      await playTrack(
        _state.queue[nextIdx],
        queue: _state.queue,
        resumePositionSec: 0,
      );
    }
  }

  /// Goes to previous track in queue or restarts current track.
  Future<void> skipPrevious() async {
    if (_state.position.inSeconds > 5) {
      await seek(Duration.zero);
      return;
    }
    final track = _state.currentTrack;
    if (track != null && onSkipPreviousOverride != null) {
      if (await onSkipPreviousOverride!(track)) return;
    }
    final prevIdx = _state.queueIndex - 1;
    if (prevIdx >= 0 && prevIdx < _state.queue.length) {
      await playTrack(
        _state.queue[prevIdx],
        queue: _state.queue,
        resumePositionSec: 0,
      );
    }
  }

  /// Replaces the active queue for [seriesId] (e.g. after background-fetching
  /// remaining pages of a large series) while preserving the current track.
  void updateQueueForSeries(String seriesId, List<AudioTrack> fullQueue) {
    final cur = _state.currentTrack;
    if (cur == null || cur.seriesId != seriesId || fullQueue.isEmpty) return;
    final idx = fullQueue.indexWhere((t) => t.id == cur.id);
    _state = _state.copyWith(
      queue: fullQueue,
      queueIndex: idx >= 0 ? idx : _state.queueIndex,
    );
    notifyListeners();
  }

  /// Plays [track] immediately.
  ///
  /// If [track] is already in [state.queue], jumps to its existing index and
  /// starts playback without duplicating it. Otherwise prepends [track] to the
  /// front of the queue and starts playback immediately.
  Future<void> playNow(AudioTrack track) async {
    final existingIdx = _state.queue.indexWhere((t) => t.id == track.id);
    if (existingIdx >= 0) {
      await playTrack(
        track,
        queue: _state.queue,
      );
      return;
    }
    final updatedQueue = [track, ..._state.queue];
    await playTrack(
      track,
      queue: updatedQueue,
    );
  }

  /// Inserts [track] immediately after the currently playing track.
  ///
  /// Deduplicates if [track] is already in the queue without interrupting
  /// [state.currentTrack]. If the queue is empty, starts playing immediately.
  Future<void> playNext(AudioTrack track) async {
    if (_state.queue.isEmpty || _state.currentTrack == null) {
      await playTrack(track, queue: [track]);
      return;
    }

    final current = _state.currentTrack!;
    if (track.id == current.id) {
      return;
    }

    final updatedQueue = List<AudioTrack>.from(_state.queue)
      ..removeWhere((t) => t.id == track.id);
    final currentIdx = _resolveCurrentIndex(updatedQueue);
    final insertIdx = currentIdx >= 0
        ? (currentIdx + 1).clamp(0, updatedQueue.length)
        : 0;
    updatedQueue.insert(insertIdx, track);

    _state = _state.copyWith(
      queue: updatedQueue,
      queueIndex: currentIdx >= 0 ? currentIdx : 0,
    );
    notifyListeners();
    await _persistQueueState();
  }

  /// Appends [track] to the end of the queue.
  ///
  /// Deduplicates if [track] is already in the queue without interrupting
  /// [state.currentTrack]. If the queue is empty, starts playing immediately.
  Future<void> addToQueue(AudioTrack track) async {
    if (_state.queue.isEmpty || _state.currentTrack == null) {
      await playTrack(track, queue: [track]);
      return;
    }

    final current = _state.currentTrack!;
    if (track.id == current.id) {
      return;
    }

    final updatedQueue = List<AudioTrack>.from(_state.queue)
      ..removeWhere((t) => t.id == track.id)
      ..add(track);
    final currentIdx = _resolveCurrentIndex(updatedQueue);

    _state = _state.copyWith(
      queue: updatedQueue,
      queueIndex: currentIdx >= 0 ? currentIdx : _state.queueIndex,
    );
    notifyListeners();
    await _persistQueueState();
  }

  /// Removes the track at [index] from the queue, keeping [state.queueIndex]
  /// aligned with [state.currentTrack].
  ///
  /// If [index] is the currently playing track, advances to the next track
  /// (or clears/stops playback if the queue becomes empty).
  Future<void> removeFromQueue(int index) async {
    if (index < 0 || index >= _state.queue.length) return;

    final updatedQueue = List<AudioTrack>.from(_state.queue)..removeAt(index);
    if (updatedQueue.isEmpty) {
      await clearQueue(keepCurrent: false);
      return;
    }

    if (index == _state.queueIndex) {
      final nextIndex =
          index < updatedQueue.length ? index : updatedQueue.length - 1;
      await playTrack(
        updatedQueue[nextIndex],
        queue: updatedQueue,
        resumePositionSec: 0,
      );
      return;
    }

    final resolvedIdx = _resolveCurrentIndex(updatedQueue);
    final alignedIndex = resolvedIdx >= 0
        ? resolvedIdx
        : (index < _state.queueIndex
            ? _state.queueIndex - 1
            : _state.queueIndex);

    _state = _state.copyWith(
      queue: updatedQueue,
      queueIndex: alignedIndex,
    );
    notifyListeners();
    await _persistQueueState();
  }

  /// Reorders a track from [oldIndex] to [newIndex] using standard
  /// [ReorderableListView] index semantics (adjusting for [newIndex > oldIndex])
  /// while keeping [state.queueIndex] aligned with [state.currentTrack].
  Future<void> reorderQueue(int oldIndex, int newIndex) async {
    if (oldIndex < 0 || oldIndex >= _state.queue.length) return;
    if (newIndex < 0 || newIndex > _state.queue.length) return;

    var targetIndex = newIndex;
    if (targetIndex > oldIndex) {
      targetIndex -= 1;
    }
    if (targetIndex == oldIndex) return;

    final updatedQueue = List<AudioTrack>.from(_state.queue);
    final moved = updatedQueue.removeAt(oldIndex);
    updatedQueue.insert(targetIndex, moved);

    final resolvedIdx = _resolveCurrentIndex(updatedQueue);
    final alignedIndex = resolvedIdx >= 0
        ? resolvedIdx
        : _reorderedIndex(_state.queueIndex, oldIndex, targetIndex);

    _state = _state.copyWith(
      queue: updatedQueue,
      queueIndex: alignedIndex,
    );
    notifyListeners();
    await _persistQueueState();
  }

  /// Clears the playback queue.
  ///
  /// When [keepCurrent] is true and a track is active, keeps only
  /// [state.currentTrack] at index 0. Otherwise stops playback and resets the
  /// player state to idle/empty.
  Future<void> clearQueue({bool keepCurrent = false}) async {
    if (keepCurrent && _state.currentTrack != null) {
      final current = _state.currentTrack!;
      _state = _state.copyWith(
        queue: [current],
        queueIndex: 0,
      );
      notifyListeners();
      await _persistQueueState();
      return;
    }

    _currentPlayRequestId++;
    _positionSaveDebounce?.cancel();
    _sleepTimer?.cancel();
    _activeVideoHandoff = null;
    _loadedTrackId = null;
    _engineNeedsReload = false;

    _state = _state.copyWith(
      status: AudioPlaybackStatus.idle,
      clearCurrentTrack: true,
      queue: const [],
      queueIndex: -1,
      position: Duration.zero,
      duration: Duration.zero,
      bufferedPosition: Duration.zero,
      isMiniPlayerVisible: false,
      clearSleepTimer: true,
      clearError: true,
    );
    notifyListeners();
    final clearSaved = _storageService.clearPlaybackState();
    await _playbackService.stop();
    await clearSaved;
  }

  int _resolveCurrentIndex(List<AudioTrack> queue) {
    final current = _state.currentTrack;
    if (current == null) return -1;
    return queue.indexWhere((t) => t.id == current.id);
  }

  int _reorderedIndex(int currentIndex, int oldIndex, int targetIndex) {
    if (currentIndex == oldIndex) return targetIndex;
    if (oldIndex < currentIndex && targetIndex >= currentIndex) {
      return currentIndex - 1;
    }
    if (oldIndex > currentIndex && targetIndex <= currentIndex) {
      return currentIndex + 1;
    }
    return currentIndex;
  }

  Future<void> _persistQueueState() async {
    final track = _state.currentTrack;
    if (track == null) return;
    await _storageService.savePlaybackState(
      track: track,
      positionSeconds: _state.position.inSeconds,
      queue: _state.queue,
      queueIndex: _state.queueIndex,
    );
  }

  /// Starts background audio playback when a playing video transitions to
  /// background/screen-off.
  Future<void> startVideoBackgroundHandoff({
    required AudioTrack track,
    required String videoId,
    required Duration initialPosition,
  }) async {
    _activeVideoHandoff = VideoAudioHandoffState(
      videoId: videoId,
      audioTrackId: track.id,
    );
    await playTrack(
      track,
      queue: [track],
      resumePositionSec: initialPosition.inSeconds,
      isVideoHandoff: true,
    );
  }

  /// Completes a background video-to-audio handoff on foreground return.
  Future<VideoHandoffCompletion?> completeVideoBackgroundHandoff({
    required String expectedVideoId,
  }) async {
    final handoff = _activeVideoHandoff;
    if (handoff == null || handoff.videoId != expectedVideoId) {
      return null;
    }
    _activeVideoHandoff = null;

    if (_state.currentTrack?.id != handoff.audioTrackId) {
      return const VideoHandoffCompletion(
        targetVideoPositionSeconds: 0,
        wasAudioPlaying: false,
        trackChangedDuringBackground: true,
      );
    }

    final wasPlaying =
        _state.isPlaying || _state.status == AudioPlaybackStatus.loading;
    final posSec = _state.position.inSeconds;
    await pause();

    return VideoHandoffCompletion(
      targetVideoPositionSeconds: posSec < 0 ? 0 : posSec,
      wasAudioPlaying: wasPlaying,
      trackChangedDuringBackground: false,
    );
  }

  void dismissMiniPlayer() {
    _activeVideoHandoff = null;
    _state = _state.copyWith(isMiniPlayerVisible: false);
    notifyListeners();
  }

  void _onTrackCompleted() {
    // If stopAtEndOfTrack is enabled, pause and reset the flag
    if (_state.stopAtEndOfTrack) {
      _state = _state.copyWith(stopAtEndOfTrack: false);
      notifyListeners();
      unawaited(_playbackService.pause().then((_) => flushPlayback()));
      return;
    }

    final track = _state.currentTrack;
    if (track != null && onTrackCompletedOverride != null) {
      unawaited(
        onTrackCompletedOverride!(track).then((handled) {
          if (!handled &&
              _state.queue.isNotEmpty &&
              _state.queueIndex < _state.queue.length - 1) {
            skipNext();
          }
        }),
      );
      return;
    }

    // Auto-advance to next track in queue if available
    if (_state.queue.isNotEmpty && _state.queueIndex < _state.queue.length - 1) {
      skipNext();
    }
  }

  void _schedulePositionSave() {
    if (_state.currentTrack == null) return;
    _positionSaveDebounce?.cancel();
    _positionSaveDebounce = Timer(const Duration(seconds: 3), () {
      final track = _state.currentTrack;
      if (track != null) {
        final pos = _state.position.inSeconds;
        _storageService.savePosition(track.id, pos);
        _syncService.pushPlayback(
          track: track,
          positionSeconds: pos,
          durationSeconds: track.durationSeconds,
        );
      }
    });
  }

  @override
  void dispose() {
    _userSync.removeListener(_onUserStateChanged);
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

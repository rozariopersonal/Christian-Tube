import 'dart:async';
import 'dart:math';

import 'package:audio_service/audio_service.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:just_audio/just_audio.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/audio_video_focus_registry.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/audio/controllers/audio_navigation_playback_controller.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/services/audio_background_handler.dart';
import 'package:mobile/features/audio/services/audio_local_store.dart';
import 'package:mobile/features/audio/services/audio_playback_policy.dart';
import 'package:mobile/features/audio/services/audio_playback_service.dart';
import 'package:mobile/features/audio/services/audio_storage_service.dart';
import 'package:mobile/features/audio/services/audio_sync_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakePlaybackService implements AudioPlaybackService {
  final _posController = StreamController<Duration>.broadcast();
  final _durController = StreamController<Duration?>.broadcast();
  final _bufController = StreamController<Duration>.broadcast();
  final _stateController = StreamController<PlayerState>.broadcast();
  final _speedController = StreamController<double>.broadcast();
  final _errorController = StreamController<PlayerException>.broadcast();

  @override
  VoidCallback? onBecomingNoisy;

  @override
  SystemInterruptionCallback? onSystemInterruption;

  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  final Duration _buffered = Duration.zero;
  bool _playing = false;
  ProcessingState _processingState = ProcessingState.idle;
  double _speed = 1.0;

  int playCalls = 0;
  int pauseCalls = 0;
  int stopCalls = 0;
  final List<Duration> seekCalls = <Duration>[];
  final List<AudioTrack> loadedTracks = <AudioTrack>[];
  final List<int> loadedInitialPositions = <int>[];

  Completer<Duration?>? pendingLoadCompleter;

  @override
  Stream<Duration> get positionStream => _posController.stream;

  @override
  Stream<Duration?> get durationStream => _durController.stream;

  @override
  Stream<Duration> get bufferedPositionStream => _bufController.stream;

  @override
  Stream<PlayerState> get playerStateStream => _stateController.stream;

  @override
  Stream<double> get speedStream => _speedController.stream;

  @override
  Stream<PlayerException> get errorStream => _errorController.stream;

  @override
  Duration get position => _position;

  @override
  Duration get duration => _duration;

  @override
  Duration get bufferedPosition => _buffered;

  @override
  bool get isPlaying => _playing;

  @override
  PlayerState get playerState => PlayerState(_playing, _processingState);

  @override
  ProcessingState get processingState => _processingState;

  void emitPosition(Duration pos) {
    _position = pos;
    _posController.add(pos);
  }

  void emitCompleted() {
    _playing = false;
    _processingState = ProcessingState.completed;
    _stateController.add(PlayerState(false, ProcessingState.completed));
  }

  void emitPlayingState(bool playing, ProcessingState state) {
    _playing = playing;
    _processingState = state;
    _stateController.add(PlayerState(playing, state));
  }

  @override
  Future<Duration?> loadTrack(
    AudioTrack track, {
    int initialPositionSec = 0,
  }) async {
    loadedTracks.add(track);
    loadedInitialPositions.add(initialPositionSec);
    _processingState = ProcessingState.loading;
    _stateController.add(PlayerState(_playing, ProcessingState.loading));

    final Duration? resolved;
    if (pendingLoadCompleter != null) {
      resolved = await pendingLoadCompleter!.future;
    } else {
      resolved = Duration(seconds: track.durationSeconds);
    }

    _duration = resolved ?? Duration(seconds: track.durationSeconds);
    _position = Duration(seconds: initialPositionSec);
    _processingState = ProcessingState.ready;
    _durController.add(_duration);
    _stateController.add(PlayerState(_playing, ProcessingState.ready));
    return _duration;
  }

  @override
  Future<void> play() async {
    playCalls++;
    _playing = true;
    if (_processingState == ProcessingState.idle ||
        _processingState == ProcessingState.completed) {
      _processingState = ProcessingState.ready;
    }
    _stateController.add(PlayerState(true, _processingState));
  }

  @override
  Future<void> pause() async {
    pauseCalls++;
    _playing = false;
    _stateController.add(PlayerState(false, _processingState));
  }

  @override
  Future<void> stop() async {
    stopCalls++;
    _playing = false;
    _processingState = ProcessingState.idle;
    _stateController.add(PlayerState(false, ProcessingState.idle));
  }

  @override
  Future<void> seek(Duration position) async {
    seekCalls.add(position);
    _position = position;
    _posController.add(position);
  }

  @override
  Future<void> setSpeed(double speed) async {
    _speed = speed;
    _speedController.add(_speed);
  }

  @override
  Future<void> setVolume(double volume) async {}

  @override
  Future<void> dispose() async {
    await _posController.close();
    await _durController.close();
    await _bufController.close();
    await _stateController.close();
    await _speedController.close();
    await _errorController.close();
  }
}

class _NoOpAudioSyncService extends AudioSyncService {
  @override
  Future<void> pushPlayback({
    required AudioTrack track,
    required int positionSeconds,
    required int durationSeconds,
    bool force = false,
    DateTime? updatedAt,
  }) async {}

  @override
  Future<RemotePlaybackRecord?> pullPlayback() async => null;
}

AudioTrack _makeTrack(
  int index, {
  int durationSeconds = 100,
  String? youtubeVideoId,
  int? alignmentOffsetSeconds,
  String seriesTitle = 'Grace Series',
}) {
  return AudioTrack(
    id: 'track_$index',
    title: 'Message $index',
    seriesId: 'series_1',
    seriesTitle: seriesTitle,
    durationSeconds: durationSeconds,
    audioUrl: 'https://cdn.example.com/audio_$index.mp3',
    streamUrl: 'https://cdn.example.com/audio_$index.mp3',
    coverUrl: 'https://cdn.example.com/cover_$index.jpg',
    youtubeVideoId: youtubeVideoId,
    alignmentOffsetSeconds: alignmentOffsetSeconds,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late _FakePlaybackService fakePlayback;
  late AudioVideoFocusRegistry focusRegistry;
  late AudioPlaybackPolicy policy;
  late AudioLocalStore localStore;
  late AudioStorageService storageService;
  late UserPreferenceService preferenceService;
  late UserSyncService userSyncService;
  late DateTime fakeNow;
  late AudioPlayerController controller;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    fakePlayback = _FakePlaybackService();
    focusRegistry = AudioVideoFocusRegistry.forTesting();
    policy = AudioPlaybackPolicy();
    localStore = AudioLocalStore.forTesting();
    storageService = AudioStorageService();
    preferenceService = UserPreferenceService.forTesting();
    userSyncService = UserSyncService.forTesting(canSyncCheck: () => false);
    fakeNow = DateTime.utc(2026, 6, 1, 12, 0, 0);

    controller = AudioPlayerController(
      playbackService: fakePlayback,
      storageService: storageService,
      syncService: _NoOpAudioSyncService(),
      localStore: localStore,
      userSyncService: userSyncService,
      preferenceService: preferenceService,
      focusRegistry: focusRegistry,
      policy: policy,
      clock: () => fakeNow,
      random: Random(42),
      autoRestore: false,
    );
  });

  tearDown(() {
    controller.dispose();
    focusRegistry.dispose();
  });

  group('Pause-during-load single-authority invariant', () {
    test('pausing while loadTrack is in flight never calls engine.play()', () async {
      final completer = Completer<Duration?>();
      fakePlayback.pendingLoadCompleter = completer;

      final playFuture = controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);

      expect(controller.state.status, AudioPlaybackStatus.loading);
      expect(fakePlayback.playCalls, 0);

      await controller.pause();
      expect(controller.state.status, AudioPlaybackStatus.paused);
      expect(policy.state.mayPlay, isFalse);

      // Now resolve the slow network stream load.
      completer.complete(const Duration(seconds: 120));
      await playFuture;

      expect(fakePlayback.playCalls, 0);
      expect(controller.state.isPlaying, isFalse);
      expect(controller.state.status, AudioPlaybackStatus.paused);
    });
  });

  group('Focus exclusivity via AudioVideoFocusRegistry', () {
    test('acquiring video focus pauses audio immediately and never auto-resumes', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isTrue);

      final videoToken = focusRegistry.acquire(AudioFocusOwner.video);
      expect(controller.state.status, AudioPlaybackStatus.paused);
      expect(policy.state.mayPlay, isFalse);

      focusRegistry.release(videoToken, allowsResume: false);
      await Future<void>.delayed(Duration.zero);

      // Video release must NEVER auto-resume audio.
      expect(policy.state.mayPlay, isFalse);
      expect(controller.state.isPlaying, isFalse);
    });

    test('shorts focus auto-resumes on release iff keepPlaying + foreground', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isTrue);

      final initialPlayCalls = fakePlayback.playCalls;
      final shortsToken = focusRegistry.acquire(AudioFocusOwner.shorts);
      expect(controller.state.status, AudioPlaybackStatus.paused);

      focusRegistry.release(shortsToken);
      await Future<void>.delayed(Duration.zero);

      expect(policy.state.mayPlay, isTrue);
      expect(fakePlayback.playCalls, greaterThan(initialPlayCalls));
      expect(controller.state.isPlaying, isTrue);
    });

    test('shorts focus does NOT auto-resume when navigation policy is pause', () async {
      policy.setNavigation(AudioNavigationPlayback.pause);
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);

      final shortsToken = focusRegistry.acquire(AudioFocusOwner.shorts);
      expect(controller.state.status, AudioPlaybackStatus.paused);

      final playCallsBeforeRelease = fakePlayback.playCalls;
      focusRegistry.release(shortsToken);
      await Future<void>.delayed(Duration.zero);

      expect(policy.state.mayPlay, isFalse);
      expect(fakePlayback.playCalls, playCallsBeforeRelease);
    });

    test('overlapping shorts and video leases do not leak transient audio', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);

      final shortsToken = focusRegistry.acquire(AudioFocusOwner.shorts);
      final videoToken = focusRegistry.acquire(AudioFocusOwner.video);

      final playCallsBefore = fakePlayback.playCalls;
      focusRegistry.release(shortsToken);
      await Future<void>.delayed(Duration.zero);
      expect(policy.state.mayPlay, isFalse);
      expect(fakePlayback.playCalls, playCallsBefore);

      focusRegistry.release(videoToken, allowsResume: false);
      await Future<void>.delayed(Duration.zero);
      expect(policy.state.mayPlay, isFalse);
      expect(fakePlayback.playCalls, playCallsBefore);
    });

    test('output disconnect (becoming noisy) pauses permanently until explicit play()', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isTrue);

      fakePlayback.onBecomingNoisy?.call();
      await Future<void>.delayed(Duration.zero);

      expect(policy.state.mayPlay, isFalse);
      expect(controller.state.isPlaying, isFalse);

      await controller.play();
      await Future<void>.delayed(Duration.zero);
      expect(policy.state.mayPlay, isTrue);
      expect(controller.state.isPlaying, isTrue);
    });

    test('system interruption resumes only when allowsResume is true', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);

      final playCallsBefore = fakePlayback.playCalls;
      fakePlayback.onSystemInterruption?.call(true, allowsResume: true);
      expect(controller.state.status, AudioPlaybackStatus.paused);

      fakePlayback.onSystemInterruption?.call(false, allowsResume: true);
      await Future<void>.delayed(Duration.zero);
      expect(fakePlayback.playCalls, greaterThan(playCallsBefore));

      // Non-resumable interruption stays paused.
      final playCallsBeforeSecond = fakePlayback.playCalls;
      fakePlayback.onSystemInterruption?.call(true, allowsResume: false);
      fakePlayback.onSystemInterruption?.call(false, allowsResume: false);
      await Future<void>.delayed(Duration.zero);
      expect(fakePlayback.playCalls, playCallsBeforeSecond);
      expect(policy.state.mayPlay, isFalse);
    });
  });

  group('Repeat modes, Shuffle & Frozen 200-track queue', () {
    test('RepeatMode.one restarts current track from 0:00 on completion', () async {
      final tracks = [_makeTrack(1), _makeTrack(2)];
      await controller.playFromList(tracks, startIndex: 0);
      controller.setRepeatMode(AudioRepeatMode.one);
      fakePlayback.emitPosition(const Duration(seconds: 95));
      await Future<void>.delayed(Duration.zero);

      final seekCountBefore = fakePlayback.seekCalls.length;
      fakePlayback.emitCompleted();
      await Future<void>.delayed(Duration.zero);

      expect(controller.state.currentTrack?.id, 'track_1');
      expect(fakePlayback.seekCalls.length, greaterThan(seekCountBefore));
      expect(fakePlayback.seekCalls.last, Duration.zero);
    });

    test('RepeatMode.all wraps skipNext and skipPrevious cleanly', () async {
      final tracks = [_makeTrack(1), _makeTrack(2), _makeTrack(3)];
      await controller.playFromList(tracks, startIndex: 2);
      controller.setRepeatMode(AudioRepeatMode.all);

      await controller.skipNext();
      expect(controller.state.queueIndex, 0);
      expect(controller.state.currentTrack?.id, 'track_1');

      await controller.skipPrevious();
      expect(controller.state.queueIndex, 2);
      expect(controller.state.currentTrack?.id, 'track_3');
    });

    test('toggleShuffle keeps active track at index 0 and restores original order', () async {
      final tracks = List.generate(8, (i) => _makeTrack(i + 1));
      await controller.playFromList(tracks, startIndex: 3);
      expect(controller.state.currentTrack?.id, 'track_4');

      controller.toggleShuffle();
      expect(controller.state.shuffleEnabled, isTrue);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.queue.first.id, 'track_4');
      expect(controller.state.queue.length, 8);

      controller.toggleShuffle();
      expect(controller.state.shuffleEnabled, isFalse);
      expect(controller.state.queueIndex, 3);
      expect(controller.state.currentTrack?.id, 'track_4');
      expect(
        controller.state.queue.map((t) => t.id).toList(),
        tracks.map((t) => t.id).toList(),
      );
    });

    test('frozen queue bounds lists > 200 tracks to 200 centered around startIndex', () async {
      final tracks = List.generate(260, (i) => _makeTrack(i));
      await controller.playFromList(tracks, startIndex: 120);

      expect(controller.state.queue.length, AudioPlayerController.maxQueueSize);
      expect(controller.state.queueEntryIds.length, AudioPlayerController.maxQueueSize);
      expect(controller.state.currentTrack?.id, 'track_120');
      expect(controller.state.queue[controller.state.queueIndex].id, 'track_120');
      expect(controller.state.queueEntryIds.toSet().length, AudioPlayerController.maxQueueSize);
    });
  });

  group('Smart >=95% completion & Stop and dismiss persistence', () {
    test('marks track as played at >= 95% and replays from 0:00', () async {
      final track = _makeTrack(1, durationSeconds: 100);
      await controller.playTrack(track);
      await Future<void>.delayed(Duration.zero);

      fakePlayback.emitPosition(const Duration(seconds: 94));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isTrackPlayed(track.id), isFalse);

      fakePlayback.emitPosition(const Duration(seconds: 95));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isTrackPlayed(track.id), isTrue);

      final persisted = await localStore.getMarkedAsPlayedIds();
      expect(persisted, contains(track.id));

      // Replaying a completed track starts from 0:00 even if position was saved at 95s.
      await storageService.savePosition(track.id, 95);
      await controller.playTrack(track);
      expect(fakePlayback.loadedInitialPositions.last, 0);
    });

    test('stopAndDismiss hides mini-player and cold-start restoreSession never revives it', () async {
      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isMiniPlayerVisible, isTrue);

      await controller.stopAndDismiss();
      expect(controller.state.isMiniPlayerVisible, isFalse);
      expect(controller.state.isSessionDismissed, isTrue);
      expect(controller.state.status, AudioPlaybackStatus.idle);
      expect(fakePlayback.stopCalls, 1);
      expect(await localStore.isSessionDismissed(), isTrue);

      // Simulate cold start with a fresh controller reading the same SharedPreferences.
      final coldPlayback = _FakePlaybackService();
      final coldController = AudioPlayerController(
        playbackService: coldPlayback,
        storageService: storageService,
        syncService: _NoOpAudioSyncService(),
        localStore: localStore,
        userSyncService: userSyncService,
        preferenceService: preferenceService,
        focusRegistry: focusRegistry,
        autoRestore: false,
      );
      addTearDown(coldController.dispose);

      await coldController.restoreSession();
      expect(coldController.state.isMiniPlayerVisible, isFalse);
      expect(coldController.state.isSessionDismissed, isTrue);
    });
  });

  group('Screen-Off Video <-> Audio Handoff', () {
    test('normal handoff resumes video at audio position minus alignment offset', () async {
      final track = _makeTrack(
        1,
        durationSeconds: 600,
        youtubeVideoId: 'yt_abc',
        alignmentOffsetSeconds: 10,
      );

      await controller.startVideoBackgroundHandoff(
        track: track,
        videoId: 'yt_abc',
        initialPosition: const Duration(seconds: 130),
        alignmentOffsetSeconds: 10,
      );
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isTrue);
      expect(controller.activeVideoHandoff?.videoId, 'yt_abc');

      // Advance audio playhead while screen is off.
      fakePlayback.emitPosition(const Duration(seconds: 210));
      await Future<void>.delayed(Duration.zero);

      final completion = await controller.completeVideoBackgroundHandoff(
        expectedVideoId: 'yt_abc',
      );
      expect(completion, isNotNull);
      expect(completion!.wasAudioPlaying, isTrue);
      expect(completion.trackChangedDuringBackground, isFalse);
      expect(completion.audioPosition, const Duration(seconds: 210));
      expect(completion.targetVideoPositionSeconds, 200);
      expect(controller.activeVideoHandoff, isNull);
      expect(controller.state.isPlaying, isFalse);
    });

    test('lock-screen pause prevents video auto-resume on foreground return', () async {
      final handler = AudioBackgroundHandler(controller: controller);
      addTearDown(handler.dispose);

      final track = _makeTrack(1, durationSeconds: 600, youtubeVideoId: 'yt_pause');
      await controller.startVideoBackgroundHandoff(
        track: track,
        videoId: 'yt_pause',
        initialPosition: const Duration(seconds: 60),
      );
      await Future<void>.delayed(Duration.zero);

      // User pauses from lock screen.
      await handler.pause();
      await Future<void>.delayed(Duration.zero);

      final completion = await controller.completeVideoBackgroundHandoff(
        expectedVideoId: 'yt_pause',
      );
      expect(completion, isNotNull);
      expect(completion!.wasAudioPlaying, isFalse);
      expect(completion.trackChangedDuringBackground, isFalse);
    });

    test('lock-screen skip keeps audio playing and reports trackChangedDuringBackground', () async {
      final handler = AudioBackgroundHandler(controller: controller);
      addTearDown(handler.dispose);

      final track1 = _makeTrack(1, durationSeconds: 600, youtubeVideoId: 'yt_skip');
      final track2 = _makeTrack(2, durationSeconds: 400);
      await controller.startVideoBackgroundHandoff(
        track: track1,
        videoId: 'yt_skip',
        initialPosition: const Duration(seconds: 60),
      );
      await controller.addToQueue(track2);
      await Future<void>.delayed(Duration.zero);

      // User skips to next track from lock screen.
      await handler.skipToNext();
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.currentTrack?.id, 'track_2');

      final completion = await controller.completeVideoBackgroundHandoff(
        expectedVideoId: 'yt_skip',
      );
      expect(completion, isNotNull);
      expect(completion!.trackChangedDuringBackground, isTrue);
      // Audio stays playing because user explicitly moved to another track.
      expect(controller.state.isPlaying, isTrue);
    });

    test('sleep timer expiry during background handoff prevents video auto-resume', () async {
      final track = _makeTrack(1, durationSeconds: 600, youtubeVideoId: 'yt_sleep');
      await controller.startVideoBackgroundHandoff(
        track: track,
        videoId: 'yt_sleep',
        initialPosition: const Duration(seconds: 30),
      );
      controller.setSleepTimer(15);

      // Advance wall clock by 16 minutes and evaluate timer.
      fakeNow = fakeNow.add(const Duration(minutes: 16));
      controller.checkSleepTimerNow();
      await Future<void>.delayed(Duration.zero);

      final completion = await controller.completeVideoBackgroundHandoff(
        expectedVideoId: 'yt_sleep',
      );
      expect(completion, isNotNull);
      expect(completion!.wasAudioPlaying, isFalse);
    });
  });

  group('Zero artist in MediaItem & AudioBackgroundHandler transport routing', () {
    test('buildMediaItem and AudioBackgroundHandler never emit artist metadata', () async {
      final track = _makeTrack(1, seriesTitle: 'Sermon Series');
      final item = AudioPlaybackService.buildMediaItem(track);
      expect(item.artist, isNull);
      expect(item.title, track.title);
      expect(item.album, 'Sermon Series');

      final handler = AudioBackgroundHandler(controller: controller);
      addTearDown(handler.dispose);

      await controller.playFromList([track, _makeTrack(2)]);
      await Future<void>.delayed(Duration.zero);

      expect(handler.mediaItem.value, isNotNull);
      expect(handler.mediaItem.value!.artist, isNull);
      expect(handler.queue.value.length, 2);
      expect(handler.queue.value.every((m) => m.artist == null), isTrue);
      expect(handler.playbackState.value.playing, isTrue);

      // Route transport commands through handler -> controller.
      await handler.setSpeed(1.5);
      expect(controller.state.speed, 1.5);

      await handler.setRepeatMode(AudioServiceRepeatMode.all);
      expect(controller.state.repeatMode, AudioRepeatMode.all);

      await handler.setShuffleMode(AudioServiceShuffleMode.all);
      expect(controller.state.shuffleEnabled, isTrue);

      await handler.stop();
      expect(controller.state.isSessionDismissed, isTrue);
    });
  });

  group('AudioNavigationPlaybackController', () {
    test('honors pause vs keepPlaying when leaving /audio route', () async {
      final navController = AudioNavigationPlaybackController(
        playerController: controller,
        preferenceService: preferenceService,
      );
      addTearDown(navController.dispose);

      await controller.playTrack(_makeTrack(1));
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isTrue);

      // Default keepPlaying: leaving /audio keeps playing.
      expect(navController.mode, AudioNavigationPlayback.keepPlaying);
      navController.onRouteChanged('/audio');
      expect(navController.onRouteChanged('/feed'), isFalse);
      expect(controller.state.isPlaying, isTrue);

      // Switch preference to pause: leaving /audio pauses cleanly.
      await preferenceService.setAudioNavigationPlayback(
        UserPreference.audioNavPause,
        syncWithBackend: false,
      );
      expect(navController.mode, AudioNavigationPlayback.pause);

      navController.onRouteChanged('/audio/series/series_1');
      expect(navController.onRouteChanged('/bible'), isTrue);
      await Future<void>.delayed(Duration.zero);
      expect(controller.state.isPlaying, isFalse);
      expect(controller.state.status, AudioPlaybackStatus.paused);
    });
  });
}

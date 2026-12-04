import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:just_audio/just_audio.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/services/audio_playback_service.dart';
import 'package:mobile/features/audio/services/audio_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakePlaybackService implements AudioPlaybackService {
  final _posController = StreamController<Duration>.broadcast();
  final _durController = StreamController<Duration?>.broadcast();
  final _bufController = StreamController<Duration>.broadcast();
  final _stateController = StreamController<PlayerState>.broadcast();
  final _speedController = StreamController<double>.broadcast();
  final _errorController = StreamController<PlayerException>.broadcast();

  bool playing = false;
  Duration loadedPos = Duration.zero;
  int pauseCalls = 0;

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
  ProcessingState get processingState => ProcessingState.ready;

  @override
  PlayerState get playerState => PlayerState(playing, ProcessingState.ready);

  @override
  Future<Duration?> loadTrack(
    AudioTrack track, {
    int initialPositionSec = 0,
  }) async {
    loadedPos = Duration(seconds: initialPositionSec);
    _posController.add(loadedPos);
    return Duration(seconds: track.durationSeconds);
  }

  @override
  Future<void> play() async {
    playing = true;
    _stateController.add(PlayerState(true, ProcessingState.ready));
  }

  @override
  Future<void> pause() async {
    pauseCalls++;
    playing = false;
    _stateController.add(PlayerState(false, ProcessingState.ready));
  }

  @override
  Future<void> seek(Duration position) async {
    loadedPos = position;
    _posController.add(position);
  }

  @override
  Future<void> setSpeed(double speed) async {}

  @override
  Future<void> dispose() async {
    await _posController.close();
    await _durController.close();
    await _bufController.close();
    await _stateController.close();
    await _speedController.close();
    await _errorController.close();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  const track = AudioTrack(
    id: 'track_1',
    title: 'Sermon 1',
    seriesId: 'ser_1',
    seriesTitle: 'Series 1',
    speaker: 'Speaker',
    youtubeVideoId: 'vid_1',
    durationSeconds: 600,
    audioUrl: 'https://example.com/1.mp3',
  );

  const otherTrack = AudioTrack(
    id: 'track_2',
    title: 'Sermon 2',
    seriesId: 'ser_1',
    seriesTitle: 'Series 1',
    speaker: 'Speaker',
    youtubeVideoId: 'vid_2',
    durationSeconds: 600,
    audioUrl: 'https://example.com/2.mp3',
  );

  test('UserPreference defaults videoBackgroundAudioHandoff to true', () {
    const pref = UserPreference();
    expect(pref.videoBackgroundAudioHandoff, isTrue);
    expect(UserPreference.fromJson(const {}).videoBackgroundAudioHandoff, isTrue);
    expect(
      UserPreference.fromJson(const {'videoBackgroundAudioHandoff': false})
          .videoBackgroundAudioHandoff,
      isFalse,
    );
  });

  test('startVideoBackgroundHandoff and completeVideoBackgroundHandoff round-trip', () async {
    final playback = _FakePlaybackService();
    final controller = AudioPlayerController(
      playbackService: playback,
      storageService: AudioStorageService(),
    );
    addTearDown(controller.dispose);

    await controller.startVideoBackgroundHandoff(
      track: track,
      videoId: 'vid_1',
      initialPosition: const Duration(seconds: 42),
    );

    expect(controller.activeVideoHandoff?.videoId, 'vid_1');
    expect(controller.activeVideoHandoff?.audioTrackId, 'track_1');
    expect(playback.loadedPos, const Duration(seconds: 42));
    expect(controller.state.isPlaying, isTrue);

    await controller.seek(const Duration(seconds: 95));

    final completion = await controller.completeVideoBackgroundHandoff(
      expectedVideoId: 'vid_1',
    );
    expect(completion, isNotNull);
    expect(completion!.trackChangedDuringBackground, isFalse);
    expect(completion.wasAudioPlaying, isTrue);
    expect(completion.targetVideoPositionSeconds, 95);
    expect(controller.activeVideoHandoff, isNull);
    expect(playback.pauseCalls, greaterThanOrEqualTo(1));
  });

  test('completeVideoBackgroundHandoff detects track change during background', () async {
    final playback = _FakePlaybackService();
    final controller = AudioPlayerController(
      playbackService: playback,
      storageService: AudioStorageService(),
    );
    addTearDown(controller.dispose);

    await controller.startVideoBackgroundHandoff(
      track: track,
      videoId: 'vid_1',
      initialPosition: const Duration(seconds: 15),
    );

    // Simulate user skipping/playing another track while in background
    controller.setStateForTesting(
      controller.state.copyWith(
        currentTrack: otherTrack,
        status: AudioPlaybackStatus.playing,
      ),
    );

    final completion = await controller.completeVideoBackgroundHandoff(
      expectedVideoId: 'vid_1',
    );
    expect(completion, isNotNull);
    expect(completion!.trackChangedDuringBackground, isTrue);
    expect(controller.activeVideoHandoff, isNull);
  });

  test('updateQueueForSeries expands queue while preserving currentTrack and index', () async {
    final playback = _FakePlaybackService();
    final controller = AudioPlayerController(
      playbackService: playback,
      storageService: AudioStorageService(),
    );
    addTearDown(controller.dispose);

    await controller.playTrack(track, queue: [track]);
    expect(controller.state.queue.length, 1);

    controller.updateQueueForSeries('ser_1', [otherTrack, track]);
    expect(controller.state.queue.length, 2);
    expect(controller.state.queueIndex, 1);
    expect(controller.state.currentTrack?.id, 'track_1');
  });

  test('playTrack with explicit resumePositionSec: 0 ignores saved position', () async {
    final storage = AudioStorageService();
    await storage.savePosition(track.id, 75);

    final playback = _FakePlaybackService();
    final controller = AudioPlayerController(
      playbackService: playback,
      storageService: storage,
    );
    addTearDown(controller.dispose);

    await controller.playTrack(
      track,
      queue: [track],
      resumePositionSec: 0,
    );

    expect(playback.loadedPos, Duration.zero);
    expect(controller.state.position, Duration.zero);
  });

  test('completeVideoBackgroundHandoff cancels in-flight loadTrack on fast foreground return', () async {
    final playback = _SlowLoadPlaybackService();
    final controller = AudioPlayerController(
      playbackService: playback,
      storageService: AudioStorageService(),
    );
    addTearDown(controller.dispose);

    // Start handoff without awaiting loadTrack
    final handoffFuture = controller.startVideoBackgroundHandoff(
      track: track,
      videoId: 'vid_1',
      initialPosition: const Duration(seconds: 20),
    );
    await Future<void>.delayed(Duration.zero);

    final completion = await controller.completeVideoBackgroundHandoff(
      expectedVideoId: 'vid_1',
    );
    expect(completion, isNotNull);
    expect(completion!.wasAudioPlaying, isTrue);

    playback.completeLoad();
    await handoffFuture;

    expect(playback.playing, isFalse);
  });
}

class _SlowLoadPlaybackService extends _FakePlaybackService {
  final Completer<Duration?> _completer = Completer<Duration?>();

  void completeLoad() {
    if (!_completer.isCompleted) {
      _completer.complete(const Duration(minutes: 5));
    }
  }

  @override
  Future<Duration?> loadTrack(AudioTrack track, {int initialPositionSec = 0}) {
    loadedPos = Duration(seconds: initialPositionSec);
    return _completer.future;
  }
}

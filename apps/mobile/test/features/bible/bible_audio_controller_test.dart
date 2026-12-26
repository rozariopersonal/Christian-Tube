import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:just_audio/just_audio.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/services/audio_playback_service.dart';
import 'package:mobile/features/audio/services/audio_storage_service.dart';
import 'package:mobile/features/audio/services/audio_sync_service.dart';
import 'package:mobile/features/bible/controllers/bible_audio_controller.dart';
import 'package:mobile/features/bible/services/bible_audio_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakePlaybackService implements AudioPlaybackService {
  final _posController = StreamController<Duration>.broadcast();
  final _durController = StreamController<Duration?>.broadcast();
  final _bufController = StreamController<Duration>.broadcast();
  final _stateController = StreamController<PlayerState>.broadcast();
  final _speedController = StreamController<double>.broadcast();
  final _errorController = StreamController<PlayerException>.broadcast();

  bool playing = false;
  ProcessingState _processingState = ProcessingState.idle;
  Duration currentPosition = Duration.zero;
  final List<(String id, int startSec)> loaded = [];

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
  Duration get position => currentPosition;
  @override
  Duration get duration => const Duration(seconds: 60);
  @override
  Duration get bufferedPosition => const Duration(seconds: 60);
  @override
  bool get isPlaying => playing;
  @override
  ProcessingState get processingState => _processingState;
  @override
  PlayerState get playerState => PlayerState(playing, _processingState);

  @override
  Future<Duration?> loadTrack(AudioTrack track, {int initialPositionSec = 0}) async {
    loaded.add((track.id, initialPositionSec));
    currentPosition = Duration(seconds: initialPositionSec);
    _processingState = ProcessingState.ready;
    _durController.add(const Duration(seconds: 60));
    _posController.add(currentPosition);
    return const Duration(seconds: 60);
  }

  @override
  Future<void> play() async {
    playing = true;
    _processingState = ProcessingState.ready;
    _stateController.add(PlayerState(true, ProcessingState.ready));
  }

  @override
  Future<void> pause() async {
    playing = false;
    _stateController.add(PlayerState(false, _processingState));
  }

  @override
  Future<void> seek(Duration position) async {
    currentPosition = position;
    _posController.add(position);
  }

  @override
  Future<void> setSpeed(double speed) async => _speedController.add(speed);

  @override
  Future<void> setVolume(double volume) async {}

  @override
  Future<void> stop() async {
    playing = false;
    _processingState = ProcessingState.idle;
  }

  void emitPosition(Duration pos) {
    currentPosition = pos;
    _posController.add(pos);
  }

  void emitCompleted() {
    playing = false;
    _processingState = ProcessingState.completed;
    _stateController.add(PlayerState(false, ProcessingState.completed));
  }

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

class _FakeStorageService extends AudioStorageService {
  @override
  Future<StoredPlaybackState?> getLastPlaybackState() async => null;
  @override
  Future<int> getPosition(String trackId) async => 0;
  @override
  Future<void> savePosition(
    String trackId,
    int seconds, {
    DateTime? updatedAt,
  }) async {}
  @override
  Future<void> savePlaybackState({
    required AudioTrack track,
    required int positionSeconds,
    List<AudioTrack>? queue,
    int? queueIndex,
    DateTime? updatedAt,
  }) async {}
}

class _FakeSyncService implements AudioSyncService {
  @override
  Future<RemotePlaybackRecord?> pullPlayback() async => null;
  @override
  Future<void> pushPlayback({
    required AudioTrack track,
    required int positionSeconds,
    required int durationSeconds,
    bool force = false,
    DateTime? updatedAt,
  }) async {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('unsupported Bible version reports no audio and refuses playback', () async {
    final playback = _FakePlaybackService();
    final playerCtrl = AudioPlayerController(
      playbackService: playback,
      storageService: _FakeStorageService(),
      syncService: _FakeSyncService(),
    );
    final service = BibleAudioService(
      client: MockClient((_) async => throw StateError('Should not fetch')),
      apiBaseUrlProvider: () => '',
    );
    final ctrl = BibleAudioController(
      audioService: service,
      playerController: playerCtrl,
    );

    await ctrl.onReaderContextChanged(
      versionId: 'TAOBVSI',
      versionName: 'Tamil Old Version',
      languageCode: 'tam',
      bookNumber: 1,
      chapter: 1,
    );

    expect(ctrl.state.isVersionSupported, isFalse);
    expect(ctrl.state.hasChapterAudio, isFalse);
    expect(await ctrl.playChapter(), isFalse);
    expect(playback.loaded, isEmpty);

    ctrl.dispose();
    playerCtrl.dispose();
  });

  test('auto-advances across book boundary (GEN 50 -> EXO 1) and respects toggle', () async {
    final playback = _FakePlaybackService();
    final playerCtrl = AudioPlayerController(
      playbackService: playback,
      storageService: _FakeStorageService(),
      syncService: _FakeSyncService(),
    );
    final client = MockClient((request) async {
      final path = request.url.path;
      if (path.endsWith('/BSB/GEN/1.json')) {
        return http.Response(
          jsonEncode({
            'thisChapterAudioLinks': {
              'david': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.mp3',
            },
          }),
          200,
        );
      }
      if (path.endsWith('/BSB/GEN/50.json')) {
        return http.Response(
          jsonEncode({
            'thisChapterAudioLinks': {
              'david': 'https://audio.bible.helloao.org/api/BSB/GEN/50/audio/david.mp3',
              'hays': 'https://audio.bible.helloao.org/api/BSB/GEN/50/audio/hays.mp3',
            },
          }),
          200,
        );
      }
      if (path.endsWith('/BSB/EXO/1.json')) {
        return http.Response(
          jsonEncode({
            'thisChapterAudioLinks': {
              'david': 'https://audio.bible.helloao.org/api/BSB/EXO/1/audio/david.mp3',
            },
          }),
          200,
        );
      }
      return http.Response('Not found', 404);
    });

    final ctrl = BibleAudioController(
      audioService: BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => '',
      ),
      playerController: playerCtrl,
    );
    final navigated = <(String, int)>[];
    ctrl.onNavigateReader = (book, ch) => navigated.add((book, ch));

    await ctrl.onReaderContextChanged(
      versionId: 'BSB',
      versionName: 'Berean Standard Bible',
      languageCode: 'en',
      bookNumber: 1,
      chapter: 50,
    );
    expect(ctrl.state.hasChapterAudio, isTrue);

    expect(await ctrl.playChapter(), isTrue);
    expect(playerCtrl.state.currentTrack?.title, 'Genesis 50');

    // Switch narrator mid-chapter preserves position
    playback.emitPosition(const Duration(seconds: 17));
    await Future<void>.delayed(Duration.zero);
    await ctrl.switchNarrator('hays');
    expect(playback.loaded.last, ('bible_audio:BSB:1:50:hays', 17));

    // Complete Genesis 50 -> auto-advances to Exodus 1, falling back to 'david'
    playback.emitCompleted();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(navigated, [('Exodus', 1)]);
    expect(playerCtrl.state.currentTrack?.title, 'Exodus 1');
    expect(ctrl.state.activeNarrator, 'david');

    // Turn off auto-advance -> completion should not advance
    await ctrl.toggleAutoAdvance();
    expect(ctrl.state.autoAdvanceChapter, isFalse);
    final countBefore = playback.loaded.length;
    playback.emitCompleted();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(playback.loaded.length, countBefore);

    // Manual skipPrevious & skipNext through AudioPlayerController hooks
    expect(playerCtrl.canSkipPrevious, isTrue);
    await playerCtrl.skipPrevious();
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(playerCtrl.state.currentTrack?.title, 'Genesis 50');

    expect(playerCtrl.canSkipNext, isTrue);
    await playerCtrl.skipNext();
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(playerCtrl.state.currentTrack?.title, 'Exodus 1');
    expect(ctrl.isPlayingCurrentReaderChapter, isFalse);

    // At Genesis 1, hasPreviousChapter is false when position <= 5s
    expect(await ctrl.playChapter(bookNumber: 1, chapter: 1), isTrue);
    expect(ctrl.hasPreviousChapter, isFalse);
    expect(ctrl.hasNextChapter, isTrue);

    ctrl.dispose();
    playerCtrl.dispose();
  });

  test('surfaces BibleAudioFetchException message when chapter fetch fails', () async {
    final playback = _FakePlaybackService();
    final playerCtrl = AudioPlayerController(
      playbackService: playback,
      storageService: _FakeStorageService(),
      syncService: _FakeSyncService(),
    );
    final client = MockClient((_) async => http.Response('Server error', 503));
    final ctrl = BibleAudioController(
      audioService: BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => '',
      ),
      playerController: playerCtrl,
    );

    final ok = await ctrl.playChapter(
      versionId: 'BSB',
      versionName: 'Berean Standard Bible',
      languageCode: 'en',
      bookNumber: 1,
      chapter: 1,
    );
    expect(ok, isFalse);
    expect(ctrl.state.errorMessage, contains('503'));

    ctrl.dispose();
    playerCtrl.dispose();
  });

  test('loads optional verse timings when present and tracks active verse', () async {
    final playback = _FakePlaybackService();
    final playerCtrl = AudioPlayerController(
      playbackService: playback,
      storageService: _FakeStorageService(),
      syncService: _FakeSyncService(),
    );
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/BSB/GEN/1.json')) {
        return http.Response(
          jsonEncode({
            'thisChapterAudioLinks': {
              'david': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.mp3',
            },
            'thisChapterAudioTimings': {
              'david': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.audioTimings.json',
            },
          }),
          200,
        );
      }
      if (request.url.path.endsWith('david.audioTimings.json')) {
        return http.Response(jsonEncode({'verses': [0.0, 4.0, 9.0]}), 200);
      }
      return http.Response('Not found', 404);
    });

    final ctrl = BibleAudioController(
      audioService: BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => '',
      ),
      playerController: playerCtrl,
    );

    await ctrl.onReaderContextChanged(
      versionId: 'BSB',
      versionName: 'Berean Standard Bible',
      languageCode: 'en',
      bookNumber: 1,
      chapter: 1,
    );
    await ctrl.playChapter();
    await Future<void>.delayed(const Duration(milliseconds: 20));

    playback.emitPosition(const Duration(seconds: 5));
    await Future<void>.delayed(Duration.zero);
    expect(ctrl.state.activeVerseNumber, 2);

    ctrl.dispose();
    playerCtrl.dispose();
  });
}

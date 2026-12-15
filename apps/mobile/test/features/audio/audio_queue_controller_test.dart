import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:just_audio/just_audio.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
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

  bool playing = false;
  ProcessingState _processingState = ProcessingState.idle;
  final List<String> loadedTrackIds = [];
  int playCalls = 0;
  int pauseCalls = 0;
  int stopCalls = 0;
  Completer<void>? playbackCompletion;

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
  Duration get position => Duration.zero;

  @override
  Duration get duration => Duration.zero;

  @override
  Duration get bufferedPosition => Duration.zero;

  @override
  bool get isPlaying => playing;

  @override
  ProcessingState get processingState => _processingState;

  @override
  PlayerState get playerState => PlayerState(playing, _processingState);

  @override
  Future<Duration?> loadTrack(
    AudioTrack track, {
    int initialPositionSec = 0,
  }) async {
    loadedTrackIds.add(track.id);
    _processingState = ProcessingState.ready;
    _posController.add(Duration(seconds: initialPositionSec));
    return Duration(seconds: track.durationSeconds);
  }

  @override
  Future<void> play() async {
    playCalls++;
    playing = true;
    _processingState = ProcessingState.ready;
    _stateController.add(PlayerState(true, ProcessingState.ready));
    await playbackCompletion?.future;
  }

  @override
  Future<void> pause() async {
    pauseCalls++;
    playing = false;
    _stateController.add(PlayerState(false, _processingState));
  }

  @override
  Future<void> stop() async {
    stopCalls++;
    playing = false;
    _processingState = ProcessingState.idle;
    _stateController.add(PlayerState(false, ProcessingState.idle));
  }

  @override
  Future<void> seek(Duration position) async {
    _posController.add(position);
  }

  @override
  Future<void> setSpeed(double speed) async {}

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

class _SavedSnapshot {
  final AudioTrack track;
  final int positionSeconds;
  final List<AudioTrack>? queue;
  final int? queueIndex;

  const _SavedSnapshot({
    required this.track,
    required this.positionSeconds,
    this.queue,
    this.queueIndex,
  });
}

class _FakeStorageService implements AudioStorageService {
  final List<_SavedSnapshot> savedStates = [];
  int clearCalls = 0;

  @override
  Future<void> clearPlaybackState() async { clearCalls++; }
  final Map<String, int> positions = {};

  @override
  Future<StoredPlaybackState?> getLastPlaybackState() async => null;

  @override
  Future<int> getPosition(String trackId) async => positions[trackId] ?? 0;

  @override
  Future<Map<String, int>> getPositionsForTracks(List<String> trackIds) async =>
      const {};

  @override
  Future<DateTime?> getPositionUpdatedAt(String trackId) async => null;

  @override
  Future<AudioTrack?> getLastTrack() async => null;

  @override
  Future<Set<String>> getInProgressSeriesIds() async => const {};

  @override
  Future<DateTime?> getLastTrackUpdatedAt() async => null;

  @override
  Future<void> saveLastTrack(AudioTrack track) async {}

  @override
  Future<void> savePosition(
    String trackId,
    int seconds, {
    DateTime? updatedAt,
  }) async {
    positions[trackId] = seconds;
  }

  @override
  Future<void> savePlaybackState({
    required AudioTrack track,
    required int positionSeconds,
    List<AudioTrack>? queue,
    int? queueIndex,
    DateTime? updatedAt,
  }) async {
    savedStates.add(
      _SavedSnapshot(
        track: track,
        positionSeconds: positionSeconds,
        queue: queue == null ? null : List<AudioTrack>.from(queue),
        queueIndex: queueIndex,
      ),
    );
  }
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

AudioTrack _makeTrack(String id, {int durationSeconds = 300}) => AudioTrack(
      id: id,
      title: 'Track $id',
      seriesId: 'series-1',
      seriesTitle: 'Series 1',
      speaker: 'Speaker',
      durationSeconds: durationSeconds,
      audioUrl: 'https://example.com/$id.mp3',
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late _FakePlaybackService playback;
  late _FakeStorageService storage;
  late _FakeSyncService sync;
  late AudioPlayerController controller;

  final t1 = _makeTrack('t1');
  final t2 = _makeTrack('t2');
  final t3 = _makeTrack('t3');
  final t4 = _makeTrack('t4');

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    playback = _FakePlaybackService();
    storage = _FakeStorageService();
    sync = _FakeSyncService();
    controller = AudioPlayerController(
      playbackService: playback,
      storageService: storage,
      syncService: sync,
    );
    await pumpEventQueue();
  });

  tearDown(() {
    controller.dispose();
  });

  group('AudioPlayerState queue helpers', () {
    test('hasNext, hasPrevious, and upNext reflect queue position', () {
      const emptyState = AudioPlayerState();
      expect(emptyState.hasNext, isFalse);
      expect(emptyState.hasPrevious, isFalse);
      expect(emptyState.upNext, isEmpty);

      final midState = AudioPlayerState(
        currentTrack: t2,
        queue: [t1, t2, t3, t4],
        queueIndex: 1,
      );
      expect(midState.hasPrevious, isTrue);
      expect(midState.hasNext, isTrue);
      expect(midState.upNext.map((t) => t.id), ['t3', 't4']);

      final lastState = AudioPlayerState(
        currentTrack: t4,
        queue: [t1, t2, t3, t4],
        queueIndex: 3,
      );
      expect(lastState.hasPrevious, isTrue);
      expect(lastState.hasNext, isFalse);
      expect(lastState.upNext, isEmpty);
    });
  });

  group('playNow', () {
    test('persists at startup and preserves later queue edits when playback ends',
        () async {
      final playbackDone = Completer<void>();
      playback.playbackCompletion = playbackDone;
      final play = controller.playNow(t1);
      await pumpEventQueue();

      expect(controller.state.isPlaying, isTrue);
      expect(storage.savedStates.last.queue?.map((track) => track.id), ['t1']);

      await controller.addToQueue(t2);
      playbackDone.complete();
      await play;

      expect(storage.savedStates.last.queue?.map((track) => track.id), ['t1', 't2']);
    });
    test('starts playing immediately on empty queue', () async {
      await controller.playNow(t1);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.isPlaying, isTrue);
      expect(playback.loadedTrackIds, ['t1']);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1']);
      expect(storage.savedStates.last.queueIndex, 0);
    });

    test('prepends track to front when not in queue and plays immediately',
        () async {
      await controller.playTrack(t2, queue: [t2, t3]);
      storage.savedStates.clear();

      await controller.playNow(t1);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.isPlaying, isTrue);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1', 't2', 't3']);
      expect(storage.savedStates.last.queueIndex, 0);
    });

    test('jumps to existing index without duplicating when already in queue',
        () async {
      await controller.playTrack(t1, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.playNow(t3);

      expect(controller.state.currentTrack?.id, 't3');
      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(controller.state.queueIndex, 2);
      expect(controller.state.isPlaying, isTrue);
      expect(storage.savedStates.last.queueIndex, 2);
    });
  });

  group('playNext', () {
    test('plays immediately when queue is empty', () async {
      await controller.playNext(t1);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.isPlaying, isTrue);
    });

    test('inserts new track at currentIndex + 1 without interrupting current',
        () async {
      await controller.playTrack(t1, queue: [t1, t3]);
      final loadsBefore = playback.loadedTrackIds.length;
      storage.savedStates.clear();

      await controller.playNext(t2);

      expect(playback.loadedTrackIds.length, loadsBefore);
      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.length, 1);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1', 't2', 't3']);
    });

    test('is a no-op when track is already currentTrack', () async {
      await controller.playTrack(t1, queue: [t1, t2]);
      storage.savedStates.clear();

      await controller.playNext(t1);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates, isEmpty);
    });

    test('deduplicates track already after currentIndex', () async {
      await controller.playTrack(t1, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.playNext(t3);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1', 't3', 't2']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1', 't3', 't2']);
    });

    test('deduplicates track before currentIndex and keeps queueIndex aligned',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.playNext(t1);

      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queue.map((t) => t.id), ['t2', 't1', 't3']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queueIndex, 0);
    });
  });

  group('addToQueue', () {
    test('plays immediately when queue is empty', () async {
      await controller.addToQueue(t1);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.isPlaying, isTrue);
    });

    test('appends new track to end and persists', () async {
      await controller.playTrack(t1, queue: [t1, t2]);
      storage.savedStates.clear();

      await controller.addToQueue(t3);

      expect(controller.state.currentTrack?.id, 't1');
      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1', 't2', 't3']);
    });

    test('is a no-op when track is currentTrack', () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.addToQueue(t2);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(controller.state.queueIndex, 1);
      expect(storage.savedStates, isEmpty);
    });

    test('deduplicates track before currentIndex and keeps queueIndex aligned',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.addToQueue(t1);

      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queue.map((t) => t.id), ['t2', 't3', 't1']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queueIndex, 0);
    });
  });

  group('removeFromQueue', () {
    test('ignores out-of-bounds indices', () async {
      await controller.playTrack(t1, queue: [t1, t2]);
      storage.savedStates.clear();

      await controller.removeFromQueue(-1);
      await controller.removeFromQueue(2);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2']);
      expect(storage.savedStates, isEmpty);
    });

    test('removes track after currentIndex without shifting queueIndex',
        () async {
      await controller.playTrack(t1, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.removeFromQueue(2);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.currentTrack?.id, 't1');
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t1', 't2']);
    });

    test('removes track before currentIndex and decrements queueIndex',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.removeFromQueue(0);

      expect(controller.state.queue.map((t) => t.id), ['t2', 't3']);
      expect(controller.state.queueIndex, 0);
      expect(controller.state.currentTrack?.id, 't2');
      expect(storage.savedStates.last.queueIndex, 0);
    });

    test('removing currentIndex advances to next track', () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.removeFromQueue(1);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't3']);
      expect(controller.state.currentTrack?.id, 't3');
      expect(controller.state.queueIndex, 1);
      expect(controller.state.isPlaying, isTrue);
      expect(storage.savedStates.last.track.id, 't3');
    });

    test('removing last track when it is currentIndex plays previous last track',
        () async {
      await controller.playTrack(t3, queue: [t1, t2, t3]);

      await controller.removeFromQueue(2);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2']);
      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queueIndex, 1);
      expect(controller.state.isPlaying, isTrue);
    });

    test('removing only track clears queue and resets to idle', () async {
      await controller.playTrack(t1, queue: [t1]);

      await controller.removeFromQueue(0);

      expect(controller.state.status, AudioPlaybackStatus.idle);
      expect(controller.state.currentTrack, isNull);
      expect(controller.state.queue, isEmpty);
      expect(controller.state.queueIndex, -1);
      expect(controller.state.isMiniPlayerVisible, isFalse);
      expect(playback.stopCalls, 1);
      expect(storage.clearCalls, 1);
    });
  });

  group('reorderQueue', () {
    test('ignores invalid or no-op indices', () async {
      await controller.playTrack(t1, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.reorderQueue(-1, 1);
      await controller.reorderQueue(3, 1);
      await controller.reorderQueue(0, -1);
      await controller.reorderQueue(0, 4);
      await controller.reorderQueue(1, 1);
      await controller.reorderQueue(1, 2); // ReorderableListView no-op

      expect(controller.state.queue.map((t) => t.id), ['t1', 't2', 't3']);
      expect(storage.savedStates, isEmpty);
    });

    test('moves item forward (newIndex > oldIndex) and updates queueIndex',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3, t4]);
      storage.savedStates.clear();

      // Move t1 (0) after t3 -> ReorderableListView passes newIndex = 3
      await controller.reorderQueue(0, 3);

      expect(controller.state.queue.map((t) => t.id), ['t2', 't3', 't1', 't4']);
      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queue?.map((t) => t.id),
          ['t2', 't3', 't1', 't4']);
      expect(storage.savedStates.last.queueIndex, 0);
    });

    test('moves item backward (newIndex < oldIndex) and updates queueIndex',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3, t4]);
      storage.savedStates.clear();

      // Move t4 (3) to index 0
      await controller.reorderQueue(3, 0);

      expect(controller.state.queue.map((t) => t.id), ['t4', 't1', 't2', 't3']);
      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queueIndex, 2);
      expect(storage.savedStates.last.queueIndex, 2);
    });

    test('moves currentTrack itself and updates queueIndex', () async {
      await controller.playTrack(t2, queue: [t1, t2, t3, t4]);
      storage.savedStates.clear();

      // Move t2 (1) to end -> ReorderableListView passes newIndex = 4
      await controller.reorderQueue(1, 4);

      expect(controller.state.queue.map((t) => t.id), ['t1', 't3', 't4', 't2']);
      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queueIndex, 3);
      expect(storage.savedStates.last.queueIndex, 3);
    });
  });

  group('clearQueue', () {
    test('clears all tracks, stops playback, and resets state to idle',
        () async {
      await controller.playTrack(t1, queue: [t1, t2, t3]);
      expect(controller.state.isMiniPlayerVisible, isTrue);

      await controller.clearQueue();
      await pumpEventQueue();

      expect(playback.stopCalls, 1);
      expect(controller.state.status, AudioPlaybackStatus.idle);
      expect(controller.state.currentTrack, isNull);
      expect(controller.state.queue, isEmpty);
      expect(controller.state.queueIndex, -1);
      expect(controller.state.position, Duration.zero);
      expect(controller.state.duration, Duration.zero);
      expect(controller.state.isMiniPlayerVisible, isFalse);
    });

    test('keepCurrent: true retains only currentTrack at index 0 and persists',
        () async {
      await controller.playTrack(t2, queue: [t1, t2, t3]);
      storage.savedStates.clear();

      await controller.clearQueue(keepCurrent: true);

      expect(playback.stopCalls, 0);
      expect(controller.state.isPlaying, isTrue);
      expect(controller.state.currentTrack?.id, 't2');
      expect(controller.state.queue.map((t) => t.id), ['t2']);
      expect(controller.state.queueIndex, 0);
      expect(storage.savedStates.last.queue?.map((t) => t.id), ['t2']);
      expect(storage.savedStates.last.queueIndex, 0);
    });

    test('keepCurrent: true with no currentTrack resets to idle/empty',
        () async {
      await controller.clearQueue(keepCurrent: true);

      expect(controller.state.status, AudioPlaybackStatus.idle);
      expect(controller.state.queue, isEmpty);
      expect(controller.state.queueIndex, -1);
    });
  });
}

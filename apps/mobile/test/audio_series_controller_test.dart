import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/controllers/audio_series_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/services/audio_catalog_service.dart';
import 'package:mobile/features/audio/services/audio_storage_service.dart';

class _FakePlayerController extends AudioPlayerController {
  AudioPlayerState _fakeState = const AudioPlayerState();

  _FakePlayerController();

  @override
  AudioPlayerState get state => _fakeState;

  @override
  Future<void> playNow(AudioTrack track) async {
    final updated = [track, ..._fakeState.queue.where((t) => t.id != track.id)];
    _fakeState = _fakeState.copyWith(
      currentTrack: track,
      queue: updated,
      queueIndex: 0,
    );
  }

  @override
  Future<void> playTrack(
    AudioTrack track, {
    List<AudioTrack>? queue,
    int? resumePositionSec,
    bool isVideoHandoff = false,
  }) async {
    final effective = queue ?? [track];
    _fakeState = _fakeState.copyWith(
      currentTrack: track,
      queue: effective,
      queueIndex: effective.indexWhere((t) => t.id == track.id),
    );
  }
}

class _FakeCatalogService extends AudioCatalogService {
  final AudioSeries? series;
  _FakeCatalogService(this.series);

  @override
  Future<AudioSeries?> getSeries(String seriesId,
          {bool forceRefresh = false}) async =>
      series;
}

class _FakeStorageService extends AudioStorageService {
  @override
  Future<AudioTrack?> getLastTrack() async => null;

  @override
  Future<int> getPosition(String trackId) async => 0;

  @override
  Future<Map<String, int>> getPositionsForTracks(List<String> trackIds) async =>
      const {};
}

AudioTrack _track(String id, String title, {String speaker = 'Zac Poonen'}) {
  return AudioTrack(
    id: id,
    title: title,
    seriesId: 's1',
    seriesTitle: 'Test Series',
    speaker: speaker,
    durationSeconds: 300,
    audioUrl: 'https://example.com/$id.mp3',
  );
}

AudioSeries _series(List<AudioTrack> tracks) {
  return AudioSeries(
    id: 's1',
    title: 'Test Series',
    description: '',
    speaker: 'Zac Poonen',
    coverUrl: null,
    trackCount: tracks.length,
    category: 'Verse By Verse',
    language: 'en',
    tracks: tracks,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('playing a song selects only the requested track', () async {
    final tracks = [_track('1', 'First'), _track('2', 'Second')];
    final songs = _series(tracks).copyWith(category: 'Songs');
    final played = <AudioTrack>[];
    final controller = AudioSeriesController(
      seriesId: 's1',
      initialSeries: songs,
      catalogService: _FakeCatalogService(songs),
      storageService: _FakeStorageService(),
      playSong: (track) async => played.add(track),
    );
    await controller.playTrack(tracks.first);
    expect(played, [tracks.first]);
    controller.dispose();
  });

  test('playing an archive track plays only that track without queueing the group',
      () async {
    SharedPreferences.setMockInitialValues({});
    final tracks = [_track('1', 'First'), _track('2', 'Second')];
    final archive = _series(tracks).copyWith(category: 'Archive');
    final fakePlayer = _FakePlayerController();
    final controller = AudioSeriesController(
      seriesId: 's1',
      initialSeries: archive,
      catalogService: _FakeCatalogService(archive),
      storageService: _FakeStorageService(),
      playerController: fakePlayer,
    );

    await controller.playTrack(tracks.first);
    expect(fakePlayer.state.queue, [tracks.first]);

    await controller.playAll();
    expect(fakePlayer.state.queue, tracks);
    fakePlayer.dispose();
    controller.dispose();
  });

  group('AudioSeriesViewState in-channel search', () {
    final tracks = [
      _track('1', 'Romans Exposition – Justification by Faith'),
      _track('2', 'Romans 5 – Peace with God'),
      _track('3', 'Kingdom of God Revealed', speaker: 'Ian Thomas'),
    ];

    test('filteredTracks returns everything when the query is blank', () {
      const state = AudioSeriesViewState(series: null);
      expect(state.isSearching, isFalse);
      expect(state.filteredTracks, isEmpty);

      final withSeries = state.copyWith(series: _series(tracks));
      expect(withSeries.filteredTracks.length, 3);
    });

    test('filteredTracks filters by title', () {
      final state = AudioSeriesViewState(series: _series(tracks))
          .copyWith(searchQuery: 'Romans');
      expect(state.isSearching, isTrue);
      expect(state.filteredTracks.length, 2);
      expect(state.filteredTracks.every((t) => t.title.contains('Romans')),
          isTrue);
    });

    test('filteredTracks filters by speaker', () {
      final state = AudioSeriesViewState(series: _series(tracks))
          .copyWith(searchQuery: 'Ian Thomas');
      expect(state.filteredTracks.length, 1);
      expect(state.filteredTracks.first.title, 'Kingdom of God Revealed');
    });

    test('filteredTracks is empty for a query that matches nothing', () {
      final state = AudioSeriesViewState(series: _series(tracks))
          .copyWith(searchQuery: 'zzz-no-match');
      expect(state.filteredTracks, isEmpty);
    });

    test('setSearchQuery updates state and clearSearch resets it', () {
      final controller = AudioSeriesController(
        seriesId: 's1',
        initialSeries: _series(tracks),
        catalogService: _FakeCatalogService(_series(tracks)),
        storageService: _FakeStorageService(),
      );

      controller.setSearchQuery('Romans');
      expect(controller.state.isSearching, isTrue);
      expect(controller.state.filteredTracks.length, 2);

      controller.clearSearch();
      expect(controller.state.isSearching, isFalse);
      expect(controller.state.filteredTracks.length, 3);

      controller.dispose();
    });
  });

  group('AudioSeriesController pagination & search regression tests', () {
    test('clearing search on a paginated series reloads full page 1', () async {
      final allTracks = [
        _track('t1', 'First Track'),
        _track('t2', 'Second Track'),
        _track('t3', 'Match Only'),
      ];
      final fake = _PaginatedFakeCatalogService(allTracks);
      final controller = AudioSeriesController(
        seriesId: 's1',
        catalogService: fake,
        storageService: _FakeStorageService(),
      );

      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(controller.state.series?.tracks.length, 2);
      expect(controller.state.hasMore, isTrue);

      controller.setSearchQuery('Match');
      await Future<void>.delayed(const Duration(milliseconds: 350));
      expect(controller.state.series?.tracks.map((t) => t.id), ['t3']);
      expect(controller.state.hasMore, isFalse);

      controller.clearSearch();
      await Future<void>.delayed(const Duration(milliseconds: 350));
      expect(controller.state.series?.tracks.length, 2);
      expect(controller.state.hasMore, isTrue);

      controller.dispose();
    });

    test('loadMore deduplicates overlapping track IDs across pages', () async {
      final allTracks = [
        _track('t1', 'First Track'),
        _track('t2', 'Second Track'),
        _track('t3', 'Third Track'),
      ];
      final fake = _PaginatedFakeCatalogService(
        allTracks,
        overlapPage2WithLastOfPage1: true,
      );
      final controller = AudioSeriesController(
        seriesId: 's1',
        catalogService: fake,
        storageService: _FakeStorageService(),
      );

      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(controller.state.series?.tracks.map((t) => t.id), ['t1', 't2']);

      await controller.loadMore();
      expect(
        controller.state.series?.tracks.map((t) => t.id),
        ['t1', 't2', 't3'],
      );

      controller.dispose();
    });
  });
}

class _PaginatedFakeCatalogService extends AudioCatalogService {
  final List<AudioTrack> allTracks;
  final bool overlapPage2WithLastOfPage1;

  _PaginatedFakeCatalogService(
    this.allTracks, {
    this.overlapPage2WithLastOfPage1 = false,
  });

  @override
  Future<AudioSeriesPageResult?> getSeriesPage(
    String seriesId, {
    int page = 1,
    int limit = 50,
    String sort = 'newest',
    String? query,
  }) async {
    final cleanQ = query?.trim().toLowerCase() ?? '';
    final filtered = cleanQ.isEmpty
        ? allTracks
        : allTracks
            .where((t) => t.title.toLowerCase().contains(cleanQ))
            .toList();
    if (cleanQ.isNotEmpty) {
      return AudioSeriesPageResult(
        series: _series(filtered),
        page: 1,
        totalTracks: filtered.length,
        hasMore: false,
      );
    }
    if (page == 1) {
      final page1 = filtered.take(2).toList();
      return AudioSeriesPageResult(
        series: _series(page1),
        page: 1,
        totalTracks: filtered.length,
        hasMore: filtered.length > 2,
      );
    }
    final page2 = overlapPage2WithLastOfPage1
        ? filtered.skip(1).toList()
        : filtered.skip(2).toList();
    return AudioSeriesPageResult(
      series: _series(page2),
      page: page,
      totalTracks: filtered.length,
      hasMore: false,
    );
  }
}
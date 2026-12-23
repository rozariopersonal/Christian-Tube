import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/adapters/sqlite_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/services/audio_catalog_service.dart';

class _FakeLocalAdapter extends Mock implements SqliteAudioCatalogAdapter {}
class _FakeRemoteAdapter extends Mock implements RemoteAudioCatalogAdapter {}

AudioSeries _series(String id) => AudioSeries(
      id: id,
      title: id,
      description: '',
      speaker: '',
      category: '',
      language: '',
      trackCount: 0,
      tracks: const <AudioTrack>[],
    );

void main() {
  late _FakeLocalAdapter local;
  late _FakeRemoteAdapter remote;
  late AudioCatalogService service;

  setUp(() {
    local = _FakeLocalAdapter();
    remote = _FakeRemoteAdapter();
    service = AudioCatalogService(localAdapter: local, remoteAdapter: remote);
    service.invalidateCaches();
    registerFallbackValue(true);
  });

  group('AudioCatalogService DB-first routing', () {
    test('reads the catalog from the backend even when the mirror is initialized', () async {
      // Even a fully-synced SQLite mirror must never be the read source.
      when(() => local.isInitialized).thenAnswer((_) async => true);
      when(() => local.fetchCatalog(forceRefresh: any(named: 'forceRefresh')))
          .thenThrow(StateError('mirror must not be read while DB is up'));
      when(() => remote.fetchCatalog(forceRefresh: any(named: 'forceRefresh')))
          .thenAnswer((_) async => [_series('db_series')]);

      final catalog = await service.getCatalog();

      expect(catalog.single.id, 'db_series');
      verify(() => remote.fetchCatalog(forceRefresh: any(named: 'forceRefresh'))).called(1);
    });

    test('reads series from the backend even when the mirror is initialized', () async {
      when(() => local.isInitialized).thenAnswer((_) async => true);
      when(() => local.fetchSeries(any(), forceRefresh: any(named: 'forceRefresh')))
          .thenThrow(StateError('mirror must not be read while DB is up'));
      when(() => remote.fetchSeries(any(), forceRefresh: any(named: 'forceRefresh')))
          .thenAnswer((_) async => _series('db_series'));

      final series = await service.getSeries('db_series');

      expect(series!.id, 'db_series');
      verify(() => remote.fetchSeries('db_series', forceRefresh: any(named: 'forceRefresh'))).called(1);
    });

    test('search goes through the backend, not the local FTS mirror', () async {
      when(() => local.isInitialized).thenAnswer((_) async => true);
      when(() => remote.search(any())).thenAnswer((_) async => [_series('hit')]);

      final results = await service.search('zac');

      expect(results.single.id, 'hit');
      verify(() => remote.search('zac')).called(1);
    });

    test('coalesces and caches confirmed missing audio matches', () async {
      when(() => local.findTrackByYoutubeId('missing')).thenAnswer((_) async => null);
      final response = Completer<AudioTrack?>();
      when(() => remote.fetchTrackByYoutubeId('missing'))
          .thenAnswer((_) => response.future);
      final first = service.findTrackByYoutubeId('missing');
      final second = service.findTrackByYoutubeId('missing');
      response.complete(null);
      expect(await Future.wait([first, second]), [null, null]);
      expect(await service.findTrackByYoutubeId('missing'), isNull);
      verify(() => remote.fetchTrackByYoutubeId('missing')).called(1);
      verify(() => local.findTrackByYoutubeId('missing')).called(1);
      service.invalidateCaches();
      expect(await service.findTrackByYoutubeId('missing'), isNull);
      verify(() => remote.fetchTrackByYoutubeId('missing')).called(1);
    });

    test('a missing remote match still checks the local mirror', () async {
      const track = AudioTrack(
        id: 'local', title: 'Local', seriesId: 's1', seriesTitle: 'Series',
        speaker: 'Speaker', durationSeconds: 120, audioUrl: 'https://example.test/a.mp3',
      );
      when(() => remote.fetchTrackByYoutubeId('local-video')).thenAnswer((_) async => null);
      when(() => local.findTrackByYoutubeId('local-video')).thenAnswer((_) async => track);
      expect(await service.findTrackByYoutubeId('local-video'), same(track));
      expect(await service.findTrackByYoutubeId('local-video'), same(track));
      verify(() => remote.fetchTrackByYoutubeId('local-video')).called(1);
      verify(() => local.findTrackByYoutubeId('local-video')).called(1);
    });

    test('a failed mirror lookup is not cached as missing', () async {
      when(() => remote.fetchTrackByYoutubeId('retry')).thenAnswer((_) async => null);
      when(() => local.findTrackByYoutubeId('retry')).thenThrow(StateError('unavailable'));
      expect(await service.findTrackByYoutubeId('retry'), isNull);
      expect(await service.findTrackByYoutubeId('retry'), isNull);
      verify(() => remote.fetchTrackByYoutubeId('retry')).called(2);
      verify(() => local.findTrackByYoutubeId('retry')).called(2);
    });

    test('network failures use the local fallback and remain retryable', () async {
      when(() => remote.fetchTrackByYoutubeId('offline'))
          .thenThrow(StateError('offline'));
      when(() => local.findTrackByYoutubeId('offline')).thenAnswer((_) async => null);
      expect(await service.findTrackByYoutubeId('offline'), isNull);
      expect(await service.findTrackByYoutubeId('offline'), isNull);
      verify(() => remote.fetchTrackByYoutubeId('offline')).called(2);
      verify(() => local.findTrackByYoutubeId('offline')).called(2);
    });

    test('findTrackByYoutubeId directly queries remote adapter', () async {
      const track = AudioTrack(
        id: 't_yt',
        title: 'Video Track',
        seriesId: 's1',
        seriesTitle: 'Series 1',
        speaker: 'Zac Poonen',
        youtubeVideoId: 'video_123',
        durationSeconds: 120,
        audioUrl: 'https://example.com/audio.mp3',
      );
      when(() => remote.fetchTrackByYoutubeId('video_123'))
          .thenAnswer((_) async => track);

      final found = await service.findTrackByYoutubeId('video_123');

      expect(found, isNotNull);
      expect(found!.id, 't_yt');
      expect(found.youtubeVideoId, 'video_123');
      verify(() => remote.fetchTrackByYoutubeId('video_123')).called(1);
      verifyNever(() => local.findTrackByYoutubeId(any()));
    });
  });
}
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/adapters/sqlite_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/models/audio_models.dart';
import 'package:mobile/features/audio/services/audio_local_store.dart';
import 'package:mobile/features/audio/services/audio_playlist_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _StubDioAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions options) handler;

  _StubDioAdapter(this.handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      handler(options);

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    RemoteAudioCatalogAdapter.invalidateCache();
  });

  group('Zero-speaker Audio Models', () {
    test('AudioSeries drops legacy speaker and preserves canonical fields', () {
      final series = AudioSeries.fromJson({
        'id': 'ser_1',
        'title': 'Romans Study',
        'description': 'Verse-by-verse study',
        'speaker': 'Legacy Speaker Name',
        'trackCount': 12,
        'category': 'Bible Study',
        'language': 'en',
        'collectionType': 'series',
        'contentKinds': ['teaching'],
        'languages': ['en', 'ta'],
        'topics': ['Grace', 'Faith'],
        'latestPublishedAt': '2026-01-15T10:00:00.000Z',
        'channelId': 'ch_123',
        'channelName': 'Gospel Channel',
        'channelThumbnail': 'https://example.com/ch.jpg',
      });

      expect(series.id, 'ser_1');
      expect(series.collectionType, 'series');
      expect(series.contentKinds, ['teaching']);
      expect(series.languages, ['en', 'ta']);
      expect(series.topics, ['Grace', 'Faith']);
      expect(series.channelId, 'ch_123');
      expect(series.channelName, 'Gospel Channel');
      expect(series.channelThumbnail, 'https://example.com/ch.jpg');
      expect(series.latestPublishedAt, DateTime.utc(2026, 1, 15, 10));

      final serialized = series.toJson();
      expect(serialized.containsKey('speaker'), isFalse);
      expect(serialized['collectionType'], 'series');
      expect(serialized['topics'], ['Grace', 'Faith']);
    });

    test('AudioTrack drops legacy speaker and preserves canonical fields', () {
      final track = AudioTrack.fromJson({
        'id': 'trk_1',
        'title': 'Romans 8 — Life in the Spirit',
        'seriesId': 'ser_1',
        'seriesTitle': 'Romans Study',
        'speaker': 'Legacy Speaker Name',
        'sequence': 4,
        'contentKind': 'teaching',
        'teachingSubtype': 'bible_study',
        'languages': ['en'],
        'topics': ['Holy Spirit', 'Assurance'],
        'scriptureReferences': [
          {'book': 'ROM', 'chapter': 8, 'verseStart': 1, 'verseEnd': 4},
        ],
        'downloadAllowed': false,
        'seekable': true,
        'alignmentOffsetSeconds': 12,
        'youtubeVideoId': 'yt_abc123',
        'durationSeconds': 2400,
        'audioUrl': 'https://cdn.example.com/rom8.mp3',
      });

      expect(track.sequence, 4);
      expect(track.contentKind, 'teaching');
      expect(track.teachingSubtype, 'bible_study');
      expect(track.languages, ['en']);
      expect(track.topics, ['Holy Spirit', 'Assurance']);
      expect(track.scriptureReferences.length, 1);
      expect(track.scriptureRefText, 'ROM 8:1-4');
      expect(track.downloadAllowed, isFalse);
      expect(track.seekable, isTrue);
      expect(track.alignmentOffsetSeconds, 12);
      expect(track.youtubeVideoId, 'yt_abc123');

      final serialized = track.toJson();
      expect(serialized.containsKey('speaker'), isFalse);
      expect(serialized['sequence'], 4);
      expect(serialized['downloadAllowed'], isFalse);
      expect(serialized['alignmentOffsetSeconds'], 12);
    });

    test('SqliteAudioCatalogAdapter v6 scrubs speaker column on upgrade from v5',
        () async {
      final tmpDir = await Directory.systemTemp.createTemp('audio_v6_test_');
      final dbPath = '${tmpDir.path}/audio_sync.sqlite';

      // Create legacy v5 database with speaker column
      final legacyDb = await openDatabase(
        dbPath,
        version: 5,
        onCreate: (db, version) async {
          await db.execute('''
            CREATE TABLE series (
              id TEXT PRIMARY KEY,
              title TEXT,
              description TEXT,
              speaker TEXT,
              category TEXT,
              language TEXT,
              coverUrl TEXT,
              trackCount INTEGER DEFAULT 0,
              latestPublishedAt INTEGER,
              channelId TEXT,
              channelName TEXT,
              channelThumbnail TEXT,
              updatedAt INTEGER
            )
          ''');
          await db.execute('''
            CREATE TABLE tracks (
              id TEXT PRIMARY KEY,
              seriesId TEXT,
              seriesTitle TEXT,
              title TEXT,
              speaker TEXT,
              durationSeconds INTEGER,
              audioUrl TEXT,
              streamUrl TEXT,
              fallbackUrl TEXT,
              coverUrl TEXT,
              thumbnailUrl TEXT,
              youtubeVideoId TEXT,
              channelName TEXT,
              publishedAt INTEGER,
              scriptureBook TEXT,
              scriptureChapter INTEGER,
              scriptureVerse INTEGER,
              updatedAt INTEGER
            )
          ''');
          await db.insert('series', {
            'id': 's_legacy',
            'title': 'Legacy Series',
            'description': 'Desc',
            'speaker': 'Should Be Scrubbed',
            'category': 'Teachings',
            'language': 'en',
            'trackCount': 1,
          });
          await db.insert('tracks', {
            'id': 't_legacy',
            'seriesId': 's_legacy',
            'seriesTitle': 'Legacy Series',
            'title': 'Legacy Track',
            'speaker': 'Should Be Scrubbed',
            'durationSeconds': 600,
            'audioUrl': 'https://example.com/a.mp3',
          });
        },
      );
      await legacyDb.close();

      final adapter = SqliteAudioCatalogAdapter(dbPathOverride: dbPath);
      final seriesCols = await adapter.tableColumnsForTesting('series');
      final trackCols = await adapter.tableColumnsForTesting('tracks');

      expect(seriesCols.contains('speaker'), isFalse);
      expect(trackCols.contains('speaker'), isFalse);
      expect(seriesCols.contains('collectionType'), isTrue);
      expect(trackCols.contains('downloadAllowed'), isTrue);

      final migrated = await adapter.fetchSeries('s_legacy');
      expect(migrated, isNotNull);
      expect(migrated!.title, 'Legacy Series');
      expect(migrated.tracks.length, 1);
      expect(migrated.tracks.first.title, 'Legacy Track');

      await adapter.close();
      await tmpDir.delete(recursive: true);
    });
  });

  group('Canonical RemoteAudioCatalogAdapter', () {
    test('consumes canonical catalog, browse, search, stream, and collection endpoints',
        () async {
      final seenUrls = <Uri>[];
      final client = MockClient((request) async {
        seenUrls.add(request.url);
        final path = request.url.path;
        if (path.endsWith('/api/audio/catalog')) {
          return http.Response(
            jsonEncode({
              'data': {
                'series': [
                  {
                    'id': 's1',
                    'title': 'Foundations',
                    'description': 'Core teachings',
                    'trackCount': 5,
                    'category': 'Teachings',
                    'language': 'en',
                    'collectionType': 'series',
                    'contentKinds': ['teaching'],
                    'topics': ['Discipleship'],
                  }
                ],
                'collections': [
                  {
                    'id': 'col_1',
                    'title': 'Start Here',
                    'collectionType': 'editorial',
                    'seriesIds': ['s1'],
                  }
                ],
                'availableLanguages': ['en', 'ta'],
                'availableTopics': ['Discipleship'],
                'availableContentKinds': ['teaching'],
              },
            }),
            200,
          );
        }
        if (path.endsWith('/api/audio/browse')) {
          return http.Response(
            jsonEncode({
              'data': {
                'items': [
                  {
                    'id': 's1',
                    'title': 'Foundations',
                    'description': 'Core teachings',
                    'trackCount': 5,
                    'category': 'Teachings',
                    'language': 'en',
                  }
                ],
                'total': 1,
                'page': 1,
                'limit': 24,
                'hasMore': false,
              },
            }),
            200,
          );
        }
        if (path.endsWith('/api/audio/search')) {
          return http.Response(
            jsonEncode({
              'data': {
                'series': [],
                'tracks': [
                  {
                    'id': 't1',
                    'title': 'Grace Upon Grace',
                    'seriesId': 's1',
                    'seriesTitle': 'Foundations',
                    'durationSeconds': 1200,
                    'audioUrl': 'https://example.com/t1.mp3',
                  }
                ],
              },
            }),
            200,
          );
        }
        if (path.endsWith('/api/audio/stream/t1')) {
          return http.Response(
            jsonEncode({
              'data': {
                'trackId': 't1',
                'streamUrl': 'https://cdn.example.com/signed/t1.mp3',
                'seekable': true,
                'downloadAllowed': true,
                'mimeType': 'audio/mpeg',
              },
            }),
            200,
          );
        }
        if (path.endsWith('/api/audio/collections/col_1')) {
          return http.Response(
            jsonEncode({
              'data': {
                'id': 'col_1',
                'title': 'Start Here',
                'seriesIds': ['s1'],
              },
            }),
            200,
          );
        }
        return http.Response('{}', 404);
      });

      final adapter = RemoteAudioCatalogAdapter(client: client);
      final catalog = await adapter.fetchCatalog(forceRefresh: true);
      expect(catalog.series.length, 1);
      expect(catalog.collections.length, 1);
      expect(catalog.availableLanguages, ['en', 'ta']);

      final page = await adapter.browse(
        filter: const AudioFilterDraft(
          contentKind: 'teaching',
          languages: {'en'},
          topics: {'Discipleship'},
        ),
      );
      expect(page.items.length, 1);

      final search = await adapter.search('grace');
      expect(search.tracks.length, 1);

      final stream = await adapter.resolveStream('t1');
      expect(stream, isNotNull);
      expect(stream!.streamUrl, 'https://cdn.example.com/signed/t1.mp3');
      expect(stream.seekable, isTrue);

      final collection = await adapter.fetchCollection('col_1');
      expect(collection?.title, 'Start Here');

      // No contractVersion query param on any request.
      for (final uri in seenUrls) {
        expect(uri.queryParameters.containsKey('contractVersion'), isFalse);
      }
    });
  });

  group('Pinned AudioLocalStore', () {
    AudioTrack makeTrack(int idx) => AudioTrack(
          id: 'trk_$idx',
          title: 'Track $idx',
          seriesId: 'ser_1',
          seriesTitle: 'Series 1',
          durationSeconds: 300 + idx,
          audioUrl: 'https://example.com/t$idx.mp3',
        );

    test('pins snapshots across multiple reasons and cleans up when unpinned',
        () async {
      final store = AudioLocalStore.forTesting();
      final track = makeTrack(1);

      await store.pinTrack(track, AudioPinReason.download);
      await store.pinTrack(track, AudioPinReason.liked);

      expect((await store.getTrackSnapshot(track.id))?.title, 'Track 1');

      // Unpin liked — snapshot remains pinned because download still holds it
      await store.unpinTrack(track.id, AudioPinReason.liked);
      expect(await store.getTrackSnapshot(track.id), isNotNull);

      // Unpin download — snapshot is now garbage collected
      await store.unpinTrack(track.id, AudioPinReason.download);
      expect(await store.getTrackSnapshot(track.id), isNull);
    });

    test('caps listening history at 200 entries and respects clearHistoryBefore',
        () async {
      final store = AudioLocalStore.forTesting();
      for (var i = 1; i <= 205; i++) {
        await store.recordHistory(
          track: makeTrack(i),
          positionSeconds: 45,
          playedAtMs: i * 1000,
        );
      }

      final history = await store.getHistory();
      expect(history.length, 200);
      expect(history.first.trackId, 'trk_205');
      expect(history.last.trackId, 'trk_6');

      await store.clearHistoryBefore(200000);
      final remaining = await store.getHistory();
      expect(remaining.length, 5);
      expect(remaining.every((e) => e.playedAtMs > 200000), isTrue);
    });

    test('persists sessionDismissed marker, markAsPlayed overrides, and activeQueue',
        () async {
      final store = AudioLocalStore.forTesting();

      expect(await store.isSessionDismissed(), isFalse);
      await store.setSessionDismissed(true);
      expect(await store.isSessionDismissed(), isTrue);

      expect(await store.isMarkedAsPlayed('trk_9'), isFalse);
      await store.markAsPlayed('trk_9');
      expect(await store.isMarkedAsPlayed('trk_9'), isTrue);
      await store.unmarkAsPlayed('trk_9');
      expect(await store.isMarkedAsPlayed('trk_9'), isFalse);

      await store.saveActiveQueue(
        [makeTrack(1), makeTrack(2)],
        queueIndex: 1,
        currentTrackId: 'trk_2',
      );
      final queue = await store.getActiveQueue();
      expect(queue, isNotNull);
      expect(queue!.tracks.length, 2);
      expect(queue.queueIndex, 1);
      expect(queue.currentTrackId, 'trk_2');
    });
  });

  group('UserPreference & Unified UserSyncService', () {
    test('UserPreference parses and serializes audio & handoff fields', () {
      const defaults = UserPreference();
      expect(defaults.audioNavigationPlayback, 'keepPlaying');
      expect(defaults.audioPlaybackSpeed, 1.0);
      expect(defaults.audioHistoryClearBefore, isNull);
      expect(defaults.videoBackgroundAudioHandoff, isTrue);

      final parsed = UserPreference.fromJson(const {
        'audioNavigationPlayback': 'pause',
        'audioPlaybackSpeed': 1.5,
        'audioHistoryClearBefore': 1700000000000,
        'videoBackgroundAudioHandoff': false,
      });

      expect(parsed.audioNavigationPlayback, 'pause');
      expect(parsed.audioPlaybackSpeed, 1.5);
      expect(parsed.audioHistoryClearBefore, 1700000000000);
      expect(parsed.videoBackgroundAudioHandoff, isFalse);

      final roundTripped = UserPreference.fromJson(parsed.toJson());
      expect(roundTripped, parsed);
    });

    test('UserPreferenceService enforces monotonic audioHistoryClearBefore',
        () async {
      final service = UserPreferenceService.forTesting();
      await service.setAudioHistoryClearBefore(5000, syncWithBackend: false);
      expect(service.preferences.audioHistoryClearBefore, 5000);

      // Older watermark must be ignored
      await service.setAudioHistoryClearBefore(3000, syncWithBackend: false);
      expect(service.preferences.audioHistoryClearBefore, 5000);

      // Newer watermark advances
      await service.setAudioHistoryClearBefore(9000, syncWithBackend: false);
      expect(service.preferences.audioHistoryClearBefore, 9000);

      await service.setVideoBackgroundAudioHandoff(false,
          syncWithBackend: false);
      expect(service.preferences.videoBackgroundAudioHandoff, isFalse);
    });

    test('UserSyncService syncs audio types with tombstones & monotonic watermark',
        () async {
      final sync = UserSyncService.forTesting(canSyncCheck: () => false);
      sync.setActiveUserForTesting('user_1');
      sync.setRemoteStateForTesting({
        'preferences': {'audioHistoryClearBefore': 1000},
        'audioHistory': [
          {
            'track': {'id': 't_old', 'title': 'Old'},
            'playedAt': 900,
          },
          {
            'track': {'id': 't_new', 'title': 'New'},
            'playedAt': 2000,
          },
          {
            'track': {'id': 't_tomb', 'title': 'Tombstoned'},
            'playedAt': 2500,
          },
        ],
        'audioHistoryTombstones': {'t_tomb': 2600},
        'audioLikes': [
          {
            'track': {'id': 't_liked'}
          }
        ],
      });

      final history = sync.audioHistoryItems();
      expect(history.map((e) => (e['track'] as Map)['id']), ['t_new']);
      expect(sync.isAudioLiked('t_liked'), isTrue);

      await sync.setAudioListenLater(trackId: 't_later', saved: true);
      expect(sync.isAudioListenLater('t_later'), isTrue);

      await sync.setAudioSeriesSaved(seriesId: 'ser_9', saved: true);
      expect(sync.isAudioSeriesSaved('ser_9'), isTrue);

      await sync.clearAudioHistory(clearBeforeMs: 3000);
      expect(sync.audioHistoryClearBefore, 3000);
      expect(sync.audioHistoryItems(), isEmpty);
    });
  });

  group('AudioPlaylistService (Unified Audio + Video Playlists)', () {
    test('supports CRUD, mixed audio+video addItem, removeItem, and reorder',
        () async {
      final capturedRequests = <RequestOptions>[];
      final dio = Dio(BaseOptions(baseUrl: 'https://api.example.com'));
      dio.httpClientAdapter = _StubDioAdapter((options) async {
        capturedRequests.add(options);
        if (options.method == 'GET' && options.path == '/api/user/playlists') {
          return ResponseBody.fromString(
            jsonEncode([
              {
                'id': 'pl_1',
                'title': 'Morning Devotion',
                'items': [
                  {
                    'id': 'i1',
                    'mediaType': 'audio',
                    'mediaId': 'trk_1',
                    'trackId': 'trk_1',
                    'title': 'Genesis 1',
                    'position': 0,
                  },
                  {
                    'id': 'i2',
                    'mediaType': 'video',
                    'mediaId': 'vid_1',
                    'videoId': 'vid_1',
                    'title': 'Sermon Video',
                    'position': 1,
                  },
                ],
              }
            ]),
            200,
            headers: {
              Headers.contentTypeHeader: ['application/json']
            },
          );
        }
        if (options.method == 'POST' && options.path == '/api/user/playlists') {
          return ResponseBody.fromString(
            jsonEncode({'id': 'pl_2', 'title': 'Study Mix', 'items': []}),
            201,
            headers: {
              Headers.contentTypeHeader: ['application/json']
            },
          );
        }
        if (options.method == 'POST' &&
            options.path == '/api/user/playlists/pl_2/items') {
          return ResponseBody.fromString(
            jsonEncode({
              'id': 'pl_2',
              'title': 'Study Mix',
              'items': [
                {
                  'id': 'i_audio',
                  'mediaType': 'audio',
                  'mediaId': 'trk_7',
                  'trackId': 'trk_7',
                  'title': 'Romans 8',
                }
              ],
            }),
            201,
            headers: {
              Headers.contentTypeHeader: ['application/json']
            },
          );
        }
        if (options.method == 'PUT' &&
            options.path == '/api/user/playlists/pl_1/items/reorder') {
          return ResponseBody.fromString(
            jsonEncode({
              'id': 'pl_1',
              'title': 'Morning Devotion',
              'items': [
                {
                  'id': 'i2',
                  'mediaType': 'video',
                  'mediaId': 'vid_1',
                  'position': 0,
                },
                {
                  'id': 'i1',
                  'mediaType': 'audio',
                  'mediaId': 'trk_1',
                  'position': 1,
                },
              ],
            }),
            200,
            headers: {
              Headers.contentTypeHeader: ['application/json']
            },
          );
        }
        if (options.method == 'DELETE') {
          return ResponseBody.fromString('', 204);
        }
        return ResponseBody.fromString('{}', 404);
      });

      final service = AudioPlaylistService.forTesting(dio: dio);

      final list = await service.listPlaylists();
      expect(list.length, 1);
      expect(list.first.audioCount, 1);
      expect(list.first.videoCount, 1);

      final created = await service.createPlaylist(title: 'Study Mix');
      expect(created?.id, 'pl_2');

      final withAudio = await service.addItem(
        'pl_2',
        mediaType: 'audio',
        mediaId: 'trk_7',
      );
      expect(withAudio?.items.first.isAudio, isTrue);
      expect(withAudio?.items.first.trackId, 'trk_7');

      final reordered = await service.reorderItems(
        'pl_1',
        list.first.items.reversed.toList(),
      );
      expect(reordered?.items.first.mediaId, 'vid_1');

      final removed = await service.removeItem(
        'pl_1',
        mediaId: 'trk_1',
        mediaType: 'audio',
      );
      expect(removed, isTrue);

      final deleted = await service.deletePlaylist('pl_2');
      expect(deleted, isTrue);
      expect(capturedRequests.length, 6);
    });
  });
}

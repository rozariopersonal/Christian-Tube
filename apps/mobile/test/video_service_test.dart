import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/feed/video_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _AsyncStubAdapter implements HttpClientAdapter {
  _AsyncStubAdapter(this.handler);
  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      handler(options);

  @override
  void close({bool force = false}) {}
}

Map<String, dynamic> _videoJson(
  String id, {
  String channelId = 'UC1',
  String type = 'VIDEO',
  String duration = '15:00',
}) =>
    {
      'id': id,
      'title': 'Video $id',
      'description': '',
      'thumbnailUrl': '',
      'channelId': channelId,
      'channelTitle': 'Channel $channelId',
      'publishedAt': '2026-01-01T00:00:00.000Z',
      'duration': duration,
      'viewCount': 100,
      'type': type,
    };

ResponseBody _jsonResponse(Object data) => ResponseBody.fromString(
      jsonEncode(data),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('status changes and unchanged subscriptions do not refetch the feed', () async {
    final paths = <String>[];
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((request) async {
        paths.add(request.path);
        return _jsonResponse([_videoJson('v1')]);
      });
    final service = VideoService.forTesting(dio: dio);
    service.updateSubscribedChannelIds({'UC1'}, triggerRefresh: true);
    await pumpEventQueue();
    service.setViewFilters(watchStatus: 'in_progress');
    service.updateSubscribedChannelIds({'UC1'}, triggerRefresh: true);
    await pumpEventQueue();
    expect(paths, ['/api/videos']);
    service.updateSubscribedChannelIds({'UC2'}, triggerRefresh: true);
    await pumpEventQueue();
    expect(paths, ['/api/videos', '/api/videos']);
  });

  test('video fallback only runs for a missing route', () async {
    final paths = <String>[];
    var status = 500;
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((request) async {
        paths.add(request.path);
        if (request.path == '/api/videos') return ResponseBody.fromString('{}', status);
        return _jsonResponse([_videoJson('v1')]);
      });
    final service = VideoService.forTesting(dio: dio);
    await service.refreshVideos();
    expect(paths, ['/api/videos']);
    expect(service.errorMessage, isNotNull);
    paths.clear();
    status = 404;
    await service.refreshVideos();
    expect(paths, ['/api/videos', '/videos']);
    expect(service.errorMessage, isNull);
  });

  test('in-progress lookups batch IDs and reuse successful results', () async {
    final batches = <List<dynamic>>[];
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((request) async {
        expect(request.path, '/api/videos/lookup');
        final ids = request.data['videoIds'] as List;
        batches.add(ids);
        return _jsonResponse([_videoJson(ids.first as String)]);
      });
    final service = VideoService.forTesting(dio: dio);
    final ids = List.generate(101, (i) => 'v$i');
    await service.loadInProgressVideos([...ids, 'v0']);
    expect(batches.map((batch) => batch.length), [100, 1]);
    expect(service.inProgressVideos.map((v) => v.id), ['v0', 'v100']);
    await service.loadInProgressVideos(ids);
    expect(batches, hasLength(2));
  });

  test('in-progress lookup failure allows fallback and explicit retry', () async {
    var fail = true;
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((request) async {
        return fail ? ResponseBody.fromString('{}', 404) : _jsonResponse([_videoJson('v1')]);
      });
    final service = VideoService.forTesting(dio: dio);
    await service.loadInProgressVideos(['v1']);
    expect(service.inProgressLookupFailed, isTrue);
    fail = false;
    await service.loadInProgressVideos(['v1'], force: true);
    expect(service.inProgressLookupFailed, isFalse);
    expect(service.inProgressVideos.single.id, 'v1');
  });

  test(
    'filter change while loading executes immediately and discards stale response',
    () async {
      final firstCompleter = Completer<ResponseBody>();
      final secondCompleter = Completer<ResponseBody>();
      var requestCount = 0;

      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
        ..httpClientAdapter = _AsyncStubAdapter((opts) {
          requestCount++;
          if (requestCount == 1) return firstCompleter.future;
          return secondCompleter.future;
        });

      final service = VideoService.forTesting(dio: dio);
      service.setFilter(onlySubscribed: false);
      expect(service.isLoading, isTrue);

      // Trigger a filter switch while the first request is still in flight.
      service.setFilter(
        category: 'Sermons',
        channelId: 'UC2',
        onlySubscribed: false,
      );
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(requestCount, 2);
      expect(service.isLoading, isTrue);

      // Complete the stale first request — must be ignored and keep isLoading true.
      firstCompleter.complete(_jsonResponse([_videoJson('stale_1')]));
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(service.videos, isEmpty);
      expect(service.isLoading, isTrue);

      // Complete the active second request.
      secondCompleter
          .complete(_jsonResponse([_videoJson('fresh_1', channelId: 'UC2')]));
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(service.isLoading, isFalse);
      expect(service.videos.map((v) => v.id), ['fresh_1']);
    },
  );

  test(
    'pagination uses raw server list length even when client filters out shorts',
    () async {
      final offsetsSeen = <int>[];
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
        ..httpClientAdapter = _AsyncStubAdapter((opts) async {
          final offset = (opts.queryParameters['offset'] as int?) ?? 0;
          offsetsSeen.add(offset);
          if (offset == 0) {
            // 20 regular videos + 5 shorts = 25 total items (full page).
            final items = <Map<String, dynamic>>[
              for (var i = 0; i < 20; i++) _videoJson('v_$i'),
              for (var i = 0; i < 5; i++)
                _videoJson('s_$i', type: 'SHORT', duration: '0:30'),
            ];
            return _jsonResponse(items);
          }
          return _jsonResponse([_videoJson('page2_v1')]);
        });

      final service = VideoService.forTesting(dio: dio);
      final firstPageLoaded = Completer<void>();
      void onFetchComplete() {
        if (!service.isLoading && !firstPageLoaded.isCompleted) {
          firstPageLoaded.complete();
        }
      }

      // setFilter starts the fetch but does not expose its Future.
      service.addListener(onFetchComplete);
      try {
        service.setFilter(onlySubscribed: false);
        await firstPageLoaded.future;
      } finally {
        service.removeListener(onFetchComplete);
      }

      expect(service.videos.length, 20);
      expect(service.hasMore, isTrue);

      await service.fetchVideos();
      expect(offsetsSeen, [0, 25]);
      expect(service.videos.length, 21);
      expect(service.hasMore, isFalse);
    },
  );

  test(
    'home cache is saved only for unfiltered home feed and not polluted by channel filter',
    () async {
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
        ..httpClientAdapter = _AsyncStubAdapter((opts) async {
          final channelId = opts.queryParameters['channelId'];
          if (channelId == 'UC_SINGLE') {
            return _jsonResponse(
              [_videoJson('channel_only', channelId: 'UC_SINGLE')],
            );
          }
          return _jsonResponse([_videoJson('home_1')]);
        });

      final service = VideoService.forTesting(dio: dio);
      service.setFilter(onlySubscribed: false);
      await Future<void>.delayed(const Duration(milliseconds: 20));

      final prefs = await SharedPreferences.getInstance();
      final homeCache = prefs.getString('ct_cached_home_feed');
      expect(homeCache, isNotNull);
      expect(homeCache, contains('home_1'));

      // Filter by single channel — must NOT overwrite ct_cached_home_feed.
      service.setFilter(channelId: 'UC_SINGLE', onlySubscribed: false);
      await Future<void>.delayed(const Duration(milliseconds: 20));

      final cacheAfterFilter = prefs.getString('ct_cached_home_feed');
      expect(cacheAfterFilter, contains('home_1'));
      expect(cacheAfterFilter, isNot(contains('channel_only')));
    },
  );

  test('sets errorMessage on network failure and clears on next fetch', () async {
    var shouldFail = true;
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((opts) async {
        if (shouldFail) {
          throw DioException.connectionError(
            requestOptions: opts,
            reason: 'Offline',
          );
        }
        return _jsonResponse([_videoJson('ok_1')]);
      });

    final service = VideoService.forTesting(dio: dio);
    final initialFetchSettled = Completer<void>();
    void onFetchSettled() {
      if (!service.isLoading && !initialFetchSettled.isCompleted) {
        initialFetchSettled.complete();
      }
    }

    service.addListener(onFetchSettled);
    service.setFilter(onlySubscribed: false);
    await initialFetchSettled.future;
    service.removeListener(onFetchSettled);

    expect(service.errorMessage, isNotNull);
    expect(service.isLoading, isFalse);

    shouldFail = false;
    await service.refreshVideos();
    expect(service.errorMessage, isNull);
    expect(service.videos.map((v) => v.id), ['ok_1']);
  });

  test(
      'supports multi-select channelIds, ViewFilters persistence, and prunes unsubscribed IDs',
      () async {
    final seenChannelIds = <String?>[];
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = _AsyncStubAdapter((opts) async {
        seenChannelIds.add(opts.queryParameters['channelIds'] as String?);
        return _jsonResponse([
          _videoJson('v1', channelId: 'UC1'),
          _videoJson('v2', channelId: 'UC2'),
        ]);
      });

    final service = VideoService.forTesting(dio: dio);
    service.updateSubscribedChannelIds({'UC1', 'UC2', 'UC3'});
    await Future<void>.delayed(const Duration(milliseconds: 20));

    service.setViewFilters(
      favouriteOnly: true,
      watchStatus: 'watched',
      channelIds: const {'UC1', 'UC2'},
    );
    await Future<void>.delayed(const Duration(milliseconds: 20));

    expect(service.favouriteOnly, isTrue);
    expect(service.watchStatus, 'watched');
    expect(service.selectedChannelIds, {'UC1', 'UC2'});
    expect(seenChannelIds.last, anyOf('UC1,UC2', 'UC2,UC1'));

    // Unsubscribing from UC2 prunes it from selectedChannelIds.
    service.updateSubscribedChannelIds({'UC1', 'UC3'});
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(service.selectedChannelIds, {'UC1'});

    service.resetAllFilters();
    expect(service.favouriteOnly, isFalse);
    expect(service.watchStatus, 'all');
    expect(service.selectedChannelIds, isEmpty);
  });
}

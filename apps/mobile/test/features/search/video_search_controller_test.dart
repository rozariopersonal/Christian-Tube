import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/features/search/controllers/video_search_controller.dart';
import 'package:mobile/features/search/models/video_search_models.dart';
import 'package:mobile/features/search/services/video_search_service.dart';

Video _video(String id, {String? title}) => Video(
      id: id,
      title: title ?? 'Video $id',
      thumbnailUrl: '',
      channelId: 'ch1',
      channelTitle: 'Test Channel',
      viewCount: 1200,
      publishedAt: DateTime(2025, 1, 1),
      duration: '12:34',
      type: 'VIDEO',
    );

Short _short(String id, {String? title}) => Short(
      id: id,
      title: title ?? 'Short $id',
      videoUrl: 'https://www.youtube.com/shorts/$id',
      thumbnailUrl: '',
      channelId: 'ch1',
      channelTitle: 'Test Channel',
      viewCount: 500,
      publishedAt: DateTime(2025, 1, 1),
      duration: '0:45',
      durationSeconds: 45,
    );

class _FakeVideoSearchService extends VideoSearchService {
  int videoCalls = 0;
  int shortCalls = 0;
  Future<List<Video>> Function({
    required String query,
    required VideoSearchSort sort,
    required int limit,
    required int offset,
    CancelToken? cancelToken,
  })? onSearchVideos;
  Future<List<Short>> Function({
    required String query,
    required VideoSearchSort sort,
    required int limit,
    required int offset,
    CancelToken? cancelToken,
  })? onSearchShorts;

  @override
  Future<List<Video>> searchVideos({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    CancelToken? cancelToken,
  }) async {
    videoCalls++;
    if (onSearchVideos != null) {
      return onSearchVideos!(
        query: query,
        sort: sort,
        limit: limit,
        offset: offset,
        cancelToken: cancelToken,
      );
    }
    return const [];
  }

  @override
  Future<List<Short>> searchShorts({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    CancelToken? cancelToken,
  }) async {
    shortCalls++;
    if (onSearchShorts != null) {
      return onSearchShorts!(
        query: query,
        sort: sort,
        limit: limit,
        offset: offset,
        cancelToken: cancelToken,
      );
    }
    return const [];
  }
}

void main() {
  group('VideoSearchController', () {
    test('ignores empty/whitespace submit and allows same-query resubmit',
        () async {
      final service = _FakeVideoSearchService()
        ..onSearchVideos = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) async =>
            [_video('v1')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.search('   ');
      expect(service.videoCalls, 0);
      expect(controller.state.hasSearched, isFalse);

      await controller.search('  grace  ');
      expect(service.videoCalls, 1);
      expect(controller.state.submittedQuery, 'grace');
      expect(controller.state.videos.map((v) => v.id), ['v1']);

      // Same-query resubmit refreshes
      await controller.search('grace');
      expect(service.videoCalls, 2);
    });

    test('All mode fetches Videos and Shorts in parallel and separates them',
        () async {
      final service = _FakeVideoSearchService();
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_video('v1'), _video('v2')];
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_short('s1')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.search('grace');
      expect(service.videoCalls, 1);
      expect(service.shortCalls, 1);
      expect(controller.state.videos.length, 2);
      expect(controller.state.shorts.length, 1);
      expect(controller.state.errorMessage, isNull);
    });

    test('All mode partial failure still renders surviving section', () async {
      final service = _FakeVideoSearchService()
        ..onSearchVideos = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) async {
          throw DioException(requestOptions: RequestOptions(path: '/api/search'));
        }
        ..onSearchShorts = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) async =>
            [_short('s1'), _short('s2')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.search('grace');
      expect(controller.state.errorMessage, isNull);
      expect(controller.state.shorts.length, 2);
      expect(controller.state.videos, isEmpty);

      // Switching to Videos MUST re-fetch because VIDEO failed in All
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_video('v9')];
      await controller.selectFilter(VideoSearchFilter.videos);
      expect(service.videoCalls, 2);
      expect(controller.state.videos.map((v) => v.id), ['v9']);
    });

    test('All <-> Videos reuses cached Videos symmetrically when query matches',
        () async {
      final service = _FakeVideoSearchService();
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_video('v1')];
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_short('s1')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.search('grace');
      expect(service.videoCalls, 1);
      expect(service.shortCalls, 1);

      // All -> Videos: zero extra network calls
      await controller.selectFilter(
        VideoSearchFilter.videos,
        currentInputText: 'grace',
      );
      expect(service.videoCalls, 1);
      expect(controller.state.videos.length, 1);

      // Videos -> All: zero extra network calls since both cached
      await controller.selectFilter(
        VideoSearchFilter.all,
        currentInputText: 'grace',
      );
      expect(service.videoCalls, 1);
      expect(service.shortCalls, 1);

      // Edited input text bypasses cache reuse
      await controller.selectFilter(
        VideoSearchFilter.videos,
        currentInputText: 'prayer',
      );
      expect(service.videoCalls, 2);
      expect(controller.state.submittedQuery, 'prayer');
    });

    test('All -> Shorts preserves seeded Shorts on background fetch error',
        () async {
      final service = _FakeVideoSearchService();
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_video('v1')];
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_short('s1'), _short('s2')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.search('grace');

      // Next Shorts call fails
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async {
        throw DioException(requestOptions: RequestOptions(path: '/api/search'));
      };

      await controller.selectFilter(
        VideoSearchFilter.shorts,
        currentInputText: 'grace',
      );
      expect(controller.state.shorts.length, 2);
      expect(controller.state.errorMessage, isNull);
      expect(controller.state.loadMoreError, isNotNull);
    });

    test('cancels superseded in-flight requests and ignores stale responses',
        () async {
      final firstCompleter = Completer<List<Video>>();
      CancelToken? firstToken;

      final service = _FakeVideoSearchService()
        ..onSearchVideos = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) {
          if (query == 'first') {
            firstToken = cancelToken;
            return firstCompleter.future;
          }
          return Future.value([_video('second_v1')]);
        };

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await controller.selectFilter(VideoSearchFilter.videos);
      final firstFuture = controller.search('first');
      await controller.search('second');

      expect(firstToken?.isCancelled, isTrue);
      firstCompleter.complete([_video('stale_v1')]);
      await firstFuture;

      expect(controller.state.submittedQuery, 'second');
      expect(controller.state.videos.map((v) => v.id), ['second_v1']);
    });

    test('pagination deduplicates IDs and keeps results on loadMore error',
        () async {
      final page1 = List.generate(24, (i) => _video('v$i'));
      final service = _FakeVideoSearchService()
        ..onSearchVideos = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) async {
          if (offset == 0) return page1;
          if (offset == 24) {
            return [_video('v23'), _video('v24'), _video('v25')];
          }
          return const [];
        };

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);
      await controller.selectFilter(VideoSearchFilter.videos);
      await controller.search('grace');

      expect(controller.state.hasMore, isTrue);
      await controller.loadMore();
      expect(controller.state.videos.length, 26); // v23 deduped
      expect(controller.state.hasMore, isFalse);

      // Simulate loadMore error on fresh search
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async {
        if (offset == 0) return page1;
        throw DioException(requestOptions: RequestOptions(path: '/api/search'));
      };
      await controller.search('hope');
      await controller.loadMore();
      expect(controller.state.videos.length, 24);
      expect(controller.state.loadMoreError, isNotNull);
    });

    test('multi-select preserves tap order and clears on sort/shorts/clear',
        () async {
      final service = _FakeVideoSearchService()
        ..onSearchVideos = ({
          required query,
          required sort,
          required limit,
          required offset,
          cancelToken,
        }) async =>
            [_video('v1'), _video('v2'), _video('v3')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);
      await controller.search('grace');

      controller.enterSelectionMode(initialVideoId: 'v3');
      expect(controller.state.isSelectionMode, isTrue);
      expect(controller.state.selectedVideoIds, ['v3']);

      controller.toggleVideoSelection('v1');
      expect(controller.state.selectedVideos.map((v) => v.id), ['v3', 'v1']);

      controller.toggleSelectAllVideos();
      expect(controller.state.allVideosSelected, isTrue);
      expect(controller.state.selectedVideoIds.length, 3);

      controller.toggleSelectAllVideos();
      expect(controller.state.selectedVideoIds, isEmpty);
      expect(controller.state.isSelectionMode, isTrue);

      // Preserved across All -> Videos
      controller.toggleVideoSelection('v2');
      await controller.selectFilter(
        VideoSearchFilter.videos,
        currentInputText: 'grace',
      );
      expect(controller.state.isSelectionMode, isTrue);
      expect(controller.state.selectedVideoIds, ['v2']);

      // Cleared on sort change
      await controller.selectSort(
        VideoSearchSort.latest,
        currentInputText: 'grace',
      );
      expect(controller.state.isSelectionMode, isFalse);
      expect(controller.state.selectedVideoIds, isEmpty);

      // Cleared on clear()
      controller.enterSelectionMode(initialVideoId: 'v1');
      controller.clear();
      expect(controller.state.isSelectionMode, isFalse);
      expect(controller.state.hasSearched, isFalse);
    });

    test('refresh, Shorts pagination, and All both-fail error handling',
        () async {
      final shortsPage1 = List.generate(24, (i) => _short('s$i'));
      final service = _FakeVideoSearchService();
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async {
        if (offset == 0) return shortsPage1;
        return [_short('s23'), _short('s24')];
      };
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_video('v1')];

      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      // Videos -> All symmetric reuse when Shorts not yet fetched
      await controller.selectFilter(VideoSearchFilter.videos);
      await controller.search('grace');
      expect(service.videoCalls, 1);
      expect(service.shortCalls, 0);

      await controller.selectFilter(
        VideoSearchFilter.all,
        currentInputText: 'grace',
      );
      expect(service.videoCalls, 1);
      expect(service.shortCalls, 1);

      // Shorts pagination deduplicates
      await controller.selectFilter(VideoSearchFilter.shorts);
      await controller.search('grace');
      expect(controller.state.hasMore, isTrue);
      await controller.loadMore();
      expect(controller.state.shorts.length, 25);

      // Refresh re-runs current query
      await controller.refresh();
      expect(controller.state.submittedQuery, 'grace');

      // All mode both-fail surfaces full errorMessage
      service.onSearchVideos = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async {
        throw DioException(requestOptions: RequestOptions(path: '/api/search'));
      };
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async {
        throw DioException(requestOptions: RequestOptions(path: '/api/search'));
      };
      await controller.selectFilter(VideoSearchFilter.all);
      await controller.search('offline');
      expect(controller.state.errorMessage, isNotNull);
    });

    test('initialFilter preselects filter and fetches only that type', () async {
      final service = _FakeVideoSearchService();
      service.onSearchShorts = ({
        required query,
        required sort,
        required limit,
        required offset,
        cancelToken,
      }) async =>
          [_short('s1')];

      final controller = VideoSearchController(
        service: service,
        initialFilter: VideoSearchFilter.shorts,
      );
      addTearDown(controller.dispose);

      expect(controller.state.filter, VideoSearchFilter.shorts);

      await controller.search('grace');
      expect(service.videoCalls, 0);
      expect(service.shortCalls, 1);
      expect(controller.state.shorts.map((s) => s.id), ['s1']);
    });
  });
}

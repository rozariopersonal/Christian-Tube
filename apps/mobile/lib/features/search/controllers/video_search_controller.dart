import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../../../core/models/short.dart';
import '../../../core/models/video.dart';
import '../models/video_search_models.dart';
import '../services/video_search_service.dart';

/// Observable controller for Video & Shorts search, pagination, caching,
/// and multi-select state.
class VideoSearchController extends ChangeNotifier {
  static const int pageSize = 24;
  static const int allModeShortsLimit = 8;

  final VideoSearchService _service;

  VideoSearchState _state;
  VideoSearchState get state => _state;

  int _searchSeq = 0;
  CancelToken? _activeCancelToken;
  bool _disposed = false;

  int _videoOffset = 0;
  int _shortOffset = 0;
  bool _hasMoreVideos = false;
  bool _hasMoreShorts = false;
  bool _videosLoadedForCurrentQuery = false;
  bool _shortsLoadedForCurrentQuery = false;

  VideoSearchController({
    VideoSearchService? service,
    VideoSearchFilter initialFilter = VideoSearchFilter.all,
  })  : _service = service ?? VideoSearchService(),
        _state = VideoSearchState(filter: initialFilter);

  void _emit(VideoSearchState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  void _cancelInFlight([String reason = 'superseded']) {
    if (_activeCancelToken != null && !_activeCancelToken!.isCancelled) {
      _activeCancelToken!.cancel(reason);
    }
    _activeCancelToken = null;
  }

  void _resetCaches() {
    _videoOffset = 0;
    _shortOffset = 0;
    _hasMoreVideos = false;
    _hasMoreShorts = false;
    _videosLoadedForCurrentQuery = false;
    _shortsLoadedForCurrentQuery = false;
  }

  /// Submits a search for [rawQuery]. Empty/whitespace queries are ignored.
  /// Re-submitting the same query refreshes results.
  Future<void> search(String rawQuery, {VideoSearchFilter? filter}) async {
    final trimmed = rawQuery.trim();
    if (trimmed.isEmpty) return;

    _cancelInFlight('superseded');
    final cancelToken = CancelToken();
    _activeCancelToken = cancelToken;
    final seq = ++_searchSeq;

    _resetCaches();
    _emit(
      _state.copyWith(
        filter: filter,
        submittedQuery: trimmed,
        hasSearched: true,
        isLoading: true,
        isRefreshing: false,
        isLoadingMore: false,
        hasMore: false,
        videos: const [],
        shorts: const [],
        isSelectionMode: false,
        selectedVideoIds: const [],
        clearErrorMessage: true,
        clearLoadMoreError: true,
      ),
    );

    await _executeInitialFetch(
      query: trimmed,
      filter: _state.filter,
      sort: _state.sort,
      seq: seq,
      cancelToken: cancelToken,
    );
  }

  /// Pull-to-refresh for the active search query. Exits selection mode cleanly.
  Future<void> refresh() async {
    if (_state.submittedQuery.isEmpty) return;
    await search(_state.submittedQuery);
  }

  Future<void> _executeInitialFetch({
    required String query,
    required VideoSearchFilter filter,
    required VideoSearchSort sort,
    required int seq,
    required CancelToken cancelToken,
    bool preserveExistingShortsOnError = false,
  }) async {
    try {
      if (filter == VideoSearchFilter.all) {
        await _fetchAllParallel(
          query: query,
          sort: sort,
          seq: seq,
          cancelToken: cancelToken,
        );
      } else if (filter == VideoSearchFilter.videos) {
        final videos = await _service.searchVideos(
          query: query,
          sort: sort,
          limit: pageSize,
          offset: 0,
          cancelToken: cancelToken,
        );
        if (_disposed || seq != _searchSeq) return;
        _videoOffset = videos.length;
        _hasMoreVideos = videos.length >= pageSize;
        _videosLoadedForCurrentQuery = true;
        _emit(
          _state.copyWith(
            videos: List<Video>.unmodifiable(videos),
            hasMore: _hasMoreVideos,
            isLoading: false,
            isRefreshing: false,
            clearErrorMessage: true,
            clearLoadMoreError: true,
          ),
        );
      } else {
        final shorts = await _service.searchShorts(
          query: query,
          sort: sort,
          limit: pageSize,
          offset: 0,
          cancelToken: cancelToken,
        );
        if (_disposed || seq != _searchSeq) return;
        _shortOffset = shorts.length;
        _hasMoreShorts = shorts.length >= pageSize;
        _shortsLoadedForCurrentQuery = true;
        _emit(
          _state.copyWith(
            shorts: List<Short>.unmodifiable(shorts),
            hasMore: _hasMoreShorts,
            isLoading: false,
            isRefreshing: false,
            clearErrorMessage: true,
            clearLoadMoreError: true,
          ),
        );
      }
    } on DioException catch (e) {
      if (CancelToken.isCancel(e)) return;
      if (_disposed || seq != _searchSeq) return;
      _handleFetchError(
        'Could not complete search. Check your connection and try again.',
        preserveExistingShortsOnError: preserveExistingShortsOnError,
      );
    } catch (e) {
      debugPrint('VideoSearchController search error: $e');
      if (_disposed || seq != _searchSeq) return;
      _handleFetchError(
        'Something went wrong while searching. Please try again.',
        preserveExistingShortsOnError: preserveExistingShortsOnError,
      );
    }
  }

  Future<void> _fetchAllParallel({
    required String query,
    required VideoSearchSort sort,
    required int seq,
    required CancelToken cancelToken,
    bool reuseCachedVideos = false,
  }) async {
    Object? videoErr;
    Object? shortErr;

    final videosFuture = reuseCachedVideos
        ? Future<List<Video>>.value(_state.videos)
        : _service
            .searchVideos(
            query: query,
            sort: sort,
            limit: pageSize,
            offset: 0,
            cancelToken: cancelToken,
          )
            .catchError((Object err) {
            videoErr = err;
            return const <Video>[];
          });

    final shortsFuture = _service
        .searchShorts(
      query: query,
      sort: sort,
      limit: allModeShortsLimit,
      offset: 0,
      cancelToken: cancelToken,
    )
        .catchError((Object err) {
      shortErr = err;
      return const <Short>[];
    });

    final results = await Future.wait<Object>([videosFuture, shortsFuture]);
    if (_disposed || seq != _searchSeq) return;

    final videoCancelled = videoErr is DioException &&
        CancelToken.isCancel(videoErr as DioException);
    final shortCancelled = shortErr is DioException &&
        CancelToken.isCancel(shortErr as DioException);
    if (videoCancelled || shortCancelled) return;

    final videos = results[0] as List<Video>;
    final shorts = results[1] as List<Short>;

    if (!reuseCachedVideos && videoErr != null && shortErr != null) {
      final isDio = videoErr is DioException || shortErr is DioException;
      _handleFetchError(
        isDio
            ? 'Could not complete search. Check your connection and try again.'
            : 'Something went wrong while searching. Please try again.',
      );
      return;
    }

    if (!reuseCachedVideos && videoErr == null) {
      _videoOffset = videos.length;
      _hasMoreVideos = videos.length >= pageSize;
      _videosLoadedForCurrentQuery = true;
    }
    if (shortErr == null) {
      _shortOffset = shorts.length;
      _hasMoreShorts = shorts.length >= allModeShortsLimit;
      _shortsLoadedForCurrentQuery = true;
    }

    _emit(
      _state.copyWith(
        videos: List<Video>.unmodifiable(videos),
        shorts: List<Short>.unmodifiable(shorts),
        hasMore: _hasMoreVideos,
        isLoading: false,
        isRefreshing: false,
        clearErrorMessage: true,
        clearLoadMoreError: true,
      ),
    );
  }

  void _handleFetchError(
    String message, {
    bool preserveExistingShortsOnError = false,
  }) {
    if (preserveExistingShortsOnError && _state.shorts.isNotEmpty) {
      _emit(
        _state.copyWith(
          isLoading: false,
          isRefreshing: false,
          loadMoreError: message,
        ),
      );
      return;
    }
    _emit(
      _state.copyWith(
        isLoading: false,
        isRefreshing: false,
        errorMessage: message,
      ),
    );
  }

  /// Switches the active filter tab (`All`, `Videos`, `Shorts`).
  ///
  /// - When idle (no query), updates filter without firing a network call.
  /// - Reuses cached Videos symmetrically across `All` <-> `Videos` when
  ///   [currentInputText] matches `submittedQuery` and Videos were loaded.
  /// - Keeps seeded Shorts visible (`isRefreshing: true`) when moving `All` -> `Shorts`.
  Future<void> selectFilter(
    VideoSearchFilter next, {
    String? currentInputText,
  }) async {
    if (_state.filter == next) return;

    final candidate = (currentInputText ?? _state.submittedQuery).trim();
    final exitSelection = next == VideoSearchFilter.shorts;

    if (candidate.isEmpty) {
      _emit(
        _state.copyWith(
          filter: next,
          isSelectionMode: exitSelection ? false : _state.isSelectionMode,
          selectedVideoIds: exitSelection ? const [] : _state.selectedVideoIds,
        ),
      );
      return;
    }

    final sameQuery = _state.hasSearched && candidate == _state.submittedQuery;

    // All -> Videos cache reuse
    if (next == VideoSearchFilter.videos &&
        sameQuery &&
        _videosLoadedForCurrentQuery) {
      _emit(
        _state.copyWith(
          filter: next,
          hasMore: _hasMoreVideos,
          clearErrorMessage: true,
          clearLoadMoreError: true,
        ),
      );
      return;
    }

    // Videos -> All symmetric cache reuse (fetch Shorts only)
    if (next == VideoSearchFilter.all &&
        sameQuery &&
        _videosLoadedForCurrentQuery) {
      if (_shortsLoadedForCurrentQuery) {
        _emit(
          _state.copyWith(
            filter: next,
            hasMore: _hasMoreVideos,
            clearErrorMessage: true,
            clearLoadMoreError: true,
          ),
        );
        return;
      }
      _cancelInFlight('filter-all');
      final cancelToken = CancelToken();
      _activeCancelToken = cancelToken;
      final seq = ++_searchSeq;
      _emit(
        _state.copyWith(
          filter: next,
          isRefreshing: true,
          hasMore: _hasMoreVideos,
          clearErrorMessage: true,
          clearLoadMoreError: true,
        ),
      );
      await _fetchAllParallel(
        query: candidate,
        sort: _state.sort,
        seq: seq,
        cancelToken: cancelToken,
        reuseCachedVideos: true,
      );
      return;
    }

    // All -> Shorts non-flickering refresh when seeded Shorts exist
    if (next == VideoSearchFilter.shorts &&
        sameQuery &&
        _state.shorts.isNotEmpty) {
      _cancelInFlight('filter-shorts');
      final cancelToken = CancelToken();
      _activeCancelToken = cancelToken;
      final seq = ++_searchSeq;
      _emit(
        _state.copyWith(
          filter: next,
          isRefreshing: true,
          isLoading: false,
          isSelectionMode: false,
          selectedVideoIds: const [],
          hasMore: _hasMoreShorts,
          clearErrorMessage: true,
          clearLoadMoreError: true,
        ),
      );
      await _executeInitialFetch(
        query: candidate,
        filter: next,
        sort: _state.sort,
        seq: seq,
        cancelToken: cancelToken,
        preserveExistingShortsOnError: true,
      );
      return;
    }

    _emit(
      _state.copyWith(
        filter: next,
        isSelectionMode: exitSelection ? false : _state.isSelectionMode,
        selectedVideoIds: exitSelection ? const [] : _state.selectedVideoIds,
      ),
    );
    await search(candidate);
  }

  /// Changes the sort order. Exits selection mode and re-queries if active.
  Future<void> selectSort(
    VideoSearchSort next, {
    String? currentInputText,
  }) async {
    if (_state.sort == next) return;
    final candidate = (currentInputText ?? _state.submittedQuery).trim();
    _emit(
      _state.copyWith(
        sort: next,
        isSelectionMode: false,
        selectedVideoIds: const [],
      ),
    );
    if (candidate.isNotEmpty) {
      await search(candidate);
    }
  }

  /// Loads the next page for the active tab (`Videos` in `All`/`Videos`,
  /// `Shorts` in `Shorts`).
  Future<void> loadMore() async {
    if (_disposed ||
        !_state.hasMore ||
        _state.isLoading ||
        _state.isRefreshing ||
        _state.isLoadingMore ||
        _state.submittedQuery.isEmpty) {
      return;
    }

    final seq = _searchSeq;
    final cancelToken = _activeCancelToken ?? CancelToken();
    _activeCancelToken = cancelToken;

    _emit(
      _state.copyWith(
        isLoadingMore: true,
        clearLoadMoreError: true,
      ),
    );

    try {
      if (_state.filter == VideoSearchFilter.shorts) {
        final batch = await _service.searchShorts(
          query: _state.submittedQuery,
          sort: _state.sort,
          limit: pageSize,
          offset: _shortOffset,
          cancelToken: cancelToken,
        );
        if (_disposed || seq != _searchSeq) return;
        final existing = _state.shorts.map((s) => s.id).toSet();
        final unique = batch.where((s) => !existing.contains(s.id)).toList();
        _shortOffset += batch.length;
        _hasMoreShorts = batch.length >= pageSize;
        _emit(
          _state.copyWith(
            shorts: List<Short>.unmodifiable([..._state.shorts, ...unique]),
            hasMore: _hasMoreShorts,
            isLoadingMore: false,
            clearLoadMoreError: true,
          ),
        );
      } else {
        final batch = await _service.searchVideos(
          query: _state.submittedQuery,
          sort: _state.sort,
          limit: pageSize,
          offset: _videoOffset,
          cancelToken: cancelToken,
        );
        if (_disposed || seq != _searchSeq) return;
        final existing = _state.videos.map((v) => v.id).toSet();
        final unique = batch.where((v) => !existing.contains(v.id)).toList();
        _videoOffset += batch.length;
        _hasMoreVideos = batch.length >= pageSize;
        _emit(
          _state.copyWith(
            videos: List<Video>.unmodifiable([..._state.videos, ...unique]),
            hasMore: _hasMoreVideos,
            isLoadingMore: false,
            clearLoadMoreError: true,
          ),
        );
      }
    } on DioException catch (e) {
      if (CancelToken.isCancel(e)) return;
      if (_disposed || seq != _searchSeq) return;
      _emit(
        _state.copyWith(
          isLoadingMore: false,
          loadMoreError: 'Could not load more results.',
        ),
      );
    } catch (e) {
      debugPrint('VideoSearchController loadMore error: $e');
      if (_disposed || seq != _searchSeq) return;
      _emit(
        _state.copyWith(
          isLoadingMore: false,
          loadMoreError: 'Could not load more results.',
        ),
      );
    }
  }

  /// Resets search back to the idle state and cancels any active requests.
  void clear() {
    _cancelInFlight('cleared');
    _searchSeq++;
    _resetCaches();
    _emit(
      VideoSearchState(
        filter: _state.filter,
        sort: _state.sort,
      ),
    );
  }

  // --- Multi-Select (Videos only) ---

  void enterSelectionMode({String? initialVideoId}) {
    if (_state.filter == VideoSearchFilter.shorts || _state.videos.isEmpty) {
      return;
    }
    final initial = <String>[
      if (initialVideoId != null &&
          _state.videos.any((v) => v.id == initialVideoId))
        initialVideoId,
    ];
    _emit(
      _state.copyWith(
        isSelectionMode: true,
        selectedVideoIds: List<String>.unmodifiable(initial),
      ),
    );
  }

  void exitSelectionMode() {
    if (!_state.isSelectionMode && _state.selectedVideoIds.isEmpty) return;
    _emit(
      _state.copyWith(
        isSelectionMode: false,
        selectedVideoIds: const [],
      ),
    );
  }

  void toggleVideoSelection(String videoId) {
    if (!_state.isSelectionMode) return;
    final next = List<String>.from(_state.selectedVideoIds);
    if (next.contains(videoId)) {
      next.remove(videoId);
    } else {
      next.add(videoId);
    }
    _emit(
      _state.copyWith(
        selectedVideoIds: List<String>.unmodifiable(next),
      ),
    );
  }

  void toggleSelectAllVideos() {
    if (!_state.isSelectionMode) return;
    if (_state.allVideosSelected) {
      _emit(_state.copyWith(selectedVideoIds: const []));
    } else {
      _emit(
        _state.copyWith(
          selectedVideoIds: List<String>.unmodifiable(
            _state.videos.map((v) => v.id),
          ),
        ),
      );
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _cancelInFlight('disposed');
    super.dispose();
  }
}

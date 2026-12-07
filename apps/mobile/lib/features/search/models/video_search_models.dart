import 'package:flutter/foundation.dart';

import '../../../core/models/short.dart';
import '../../../core/models/video.dart';

enum VideoSearchFilter {
  all('All'),
  videos('Videos'),
  shorts('Shorts');

  final String label;
  const VideoSearchFilter(this.label);
}

enum VideoSearchSort {
  relevance('Relevance', 'relevance'),
  latest('Newest', 'latest'),
  popular('Most viewed', 'popular');

  final String label;
  final String apiValue;
  const VideoSearchSort(this.label, this.apiValue);
}

@immutable
class VideoSearchState {
  final VideoSearchFilter filter;
  final VideoSearchSort sort;
  final String submittedQuery;
  final List<Video> videos;
  final List<Short> shorts;
  final bool hasSearched;
  final bool isLoading;
  final bool isRefreshing;
  final bool isLoadingMore;
  final bool hasMore;
  final String? errorMessage;
  final String? loadMoreError;
  final bool isSelectionMode;
  final List<String> selectedVideoIds;

  const VideoSearchState({
    this.filter = VideoSearchFilter.all,
    this.sort = VideoSearchSort.relevance,
    this.submittedQuery = '',
    this.videos = const [],
    this.shorts = const [],
    this.hasSearched = false,
    this.isLoading = false,
    this.isRefreshing = false,
    this.isLoadingMore = false,
    this.hasMore = false,
    this.errorMessage,
    this.loadMoreError,
    this.isSelectionMode = false,
    this.selectedVideoIds = const [],
  });

  bool get hasResultsForActiveTab {
    switch (filter) {
      case VideoSearchFilter.all:
        return videos.isNotEmpty || shorts.isNotEmpty;
      case VideoSearchFilter.videos:
        return videos.isNotEmpty;
      case VideoSearchFilter.shorts:
        return shorts.isNotEmpty;
    }
  }

  bool get allVideosSelected =>
      videos.isNotEmpty && selectedVideoIds.length >= videos.length;

  /// Returns selected [Video] items in the exact order the user tapped them.
  List<Video> get selectedVideos {
    if (selectedVideoIds.isEmpty || videos.isEmpty) return const [];
    final byId = <String, Video>{for (final v in videos) v.id: v};
    final ordered = <Video>[];
    for (final id in selectedVideoIds) {
      final v = byId[id];
      if (v != null) ordered.add(v);
    }
    return ordered;
  }

  VideoSearchState copyWith({
    VideoSearchFilter? filter,
    VideoSearchSort? sort,
    String? submittedQuery,
    List<Video>? videos,
    List<Short>? shorts,
    bool? hasSearched,
    bool? isLoading,
    bool? isRefreshing,
    bool? isLoadingMore,
    bool? hasMore,
    String? errorMessage,
    bool clearErrorMessage = false,
    String? loadMoreError,
    bool clearLoadMoreError = false,
    bool? isSelectionMode,
    List<String>? selectedVideoIds,
  }) {
    return VideoSearchState(
      filter: filter ?? this.filter,
      sort: sort ?? this.sort,
      submittedQuery: submittedQuery ?? this.submittedQuery,
      videos: videos ?? this.videos,
      shorts: shorts ?? this.shorts,
      hasSearched: hasSearched ?? this.hasSearched,
      isLoading: isLoading ?? this.isLoading,
      isRefreshing: isRefreshing ?? this.isRefreshing,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      hasMore: hasMore ?? this.hasMore,
      errorMessage:
          clearErrorMessage ? null : (errorMessage ?? this.errorMessage),
      loadMoreError:
          clearLoadMoreError ? null : (loadMoreError ?? this.loadMoreError),
      isSelectionMode: isSelectionMode ?? this.isSelectionMode,
      selectedVideoIds: selectedVideoIds ?? this.selectedVideoIds,
    );
  }
}

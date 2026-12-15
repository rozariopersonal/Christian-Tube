import 'package:flutter/foundation.dart';
import '../../../core/models/video.dart';
import '../../../core/models/video_group.dart';
import '../services/curated_videos_service.dart';
import '../services/video_groups_service.dart';

@immutable
class CuratedVideosState {
  final bool isLoading;
  final bool isSearchingYoutube;
  final bool isSubmitting;
  final List<VideoGroup> groups;
  final List<Video> videos;
  final List<YoutubeSearchResult> youtubeResults;
  final String? selectedGroupId;
  final String? selectedMediaKind;
  final String filterQuery;
  final String? errorMessage;

  const CuratedVideosState({
    this.isLoading = false,
    this.isSearchingYoutube = false,
    this.isSubmitting = false,
    this.groups = const [],
    this.videos = const [],
    this.youtubeResults = const [],
    this.selectedGroupId,
    this.selectedMediaKind,
    this.filterQuery = '',
    this.errorMessage,
  });

  CuratedVideosState copyWith({
    bool? isLoading,
    bool? isSearchingYoutube,
    bool? isSubmitting,
    List<VideoGroup>? groups,
    List<Video>? videos,
    List<YoutubeSearchResult>? youtubeResults,
    String? selectedGroupId,
    bool clearSelectedGroupId = false,
    String? selectedMediaKind,
    bool clearSelectedMediaKind = false,
    String? filterQuery,
    String? errorMessage,
    bool clearError = false,
  }) {
    return CuratedVideosState(
      isLoading: isLoading ?? this.isLoading,
      isSearchingYoutube: isSearchingYoutube ?? this.isSearchingYoutube,
      isSubmitting: isSubmitting ?? this.isSubmitting,
      groups: groups ?? this.groups,
      videos: videos ?? this.videos,
      youtubeResults: youtubeResults ?? this.youtubeResults,
      selectedGroupId: clearSelectedGroupId
          ? null
          : (selectedGroupId ?? this.selectedGroupId),
      selectedMediaKind: clearSelectedMediaKind
          ? null
          : (selectedMediaKind ?? this.selectedMediaKind),
      filterQuery: filterQuery ?? this.filterQuery,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class CuratedVideosController extends ChangeNotifier {
  final CuratedVideosService _curatedService;
  final VideoGroupsService _groupsService;

  CuratedVideosState _state = const CuratedVideosState();
  CuratedVideosState get state => _state;

  bool _disposed = false;

  CuratedVideosController({
    CuratedVideosService? curatedService,
    VideoGroupsService? groupsService,
  })  : _curatedService = curatedService ?? CuratedVideosService(),
        _groupsService = groupsService ?? VideoGroupsService();

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _emit(CuratedVideosState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  Future<void> loadInitial({bool includeAdminGroups = true}) async {
    _emit(_state.copyWith(isLoading: true, clearError: true));
    try {
      final results = await Future.wait([
        includeAdminGroups
            ? _groupsService.fetchAdminGroups()
            : _groupsService.fetchPublicGroups(forceRefresh: true),
        includeAdminGroups
            ? _curatedService.fetchCuratedVideos(
                groupId: _state.selectedGroupId,
                mediaKind: _state.selectedMediaKind,
                query: _state.filterQuery,
              )
            : Future.value(const <Video>[]),
      ]);
      _emit(_state.copyWith(
        isLoading: false,
        groups: results[0] as List<VideoGroup>,
        videos: results[1] as List<Video>,
      ));
    } catch (e) {
      _emit(_state.copyWith(
        isLoading: false,
        errorMessage: e.toString(),
      ));
    }
  }

  /// Loads only group options without altering [state.errorMessage].
  Future<void> loadGroupsOnly({bool includeAdminGroups = true}) async {
    try {
      final groups = includeAdminGroups
          ? await _groupsService.fetchAdminGroups()
          : await _groupsService.fetchPublicGroups(forceRefresh: true);
      _emit(_state.copyWith(groups: groups));
    } catch (_) {
      // Optional metadata; keep dialog usable even if group fetch fails.
    }
  }

  Future<void> refreshVideos() async {
    _emit(_state.copyWith(isLoading: true, clearError: true));
    try {
      final videos = await _curatedService.fetchCuratedVideos(
        groupId: _state.selectedGroupId,
        mediaKind: _state.selectedMediaKind,
        query: _state.filterQuery,
      );
      _emit(_state.copyWith(isLoading: false, videos: videos));
    } catch (e) {
      _emit(_state.copyWith(isLoading: false, errorMessage: e.toString()));
    }
  }

  Future<void> setFilters({
    String? groupId,
    bool clearGroup = false,
    String? mediaKind,
    bool clearMediaKind = false,
    String? query,
  }) async {
    _emit(_state.copyWith(
      selectedGroupId: groupId,
      clearSelectedGroupId: clearGroup,
      selectedMediaKind: mediaKind,
      clearSelectedMediaKind: clearMediaKind,
      filterQuery: query,
    ));
    await refreshVideos();
  }

  Future<void> searchYoutube(String query) async {
    final clean = query.trim();
    if (clean.isEmpty) {
      _emit(_state.copyWith(youtubeResults: const []));
      return;
    }
    _emit(_state.copyWith(isSearchingYoutube: true, clearError: true));
    try {
      final results = await _curatedService.searchYoutube(clean);
      _emit(_state.copyWith(
        isSearchingYoutube: false,
        youtubeResults: results,
      ));
    } catch (e) {
      _emit(_state.copyWith(
        isSearchingYoutube: false,
        errorMessage: e.toString(),
      ));
    }
  }

  void clearYoutubeResults() {
    _emit(_state.copyWith(youtubeResults: const []));
  }

  Future<Video?> addCuratedVideo({
    required String urlOrId,
    required String mediaKind,
    String? groupId,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
    String? titleOverride,
  }) async {
    _emit(_state.copyWith(isSubmitting: true, clearError: true));
    try {
      final created = await _curatedService.addCuratedVideo(
        urlOrId: urlOrId,
        mediaKind: mediaKind,
        groupId: groupId,
        newGroupName: newGroupName,
        newGroupIconName: newGroupIconName,
        newGroupIconColor: newGroupIconColor,
        titleOverride: titleOverride,
      );
      await loadInitial();
      _emit(_state.copyWith(isSubmitting: false));
      return created;
    } catch (e) {
      _emit(_state.copyWith(isSubmitting: false, errorMessage: e.toString()));
      return null;
    }
  }

  Future<bool> submitVideoRequest({
    required String youtubeUrl,
    required String mediaKind,
    String? youtubeVideoId,
    String? title,
    String? thumbnail,
    String? channelName,
    String? duration,
    String? groupId,
    String? suggestedGroupName,
    String? requestedGroupIcon,
    String? note,
  }) async {
    _emit(_state.copyWith(isSubmitting: true, clearError: true));
    try {
      await _curatedService.submitVideoRequest(
        youtubeUrl: youtubeUrl,
        mediaKind: mediaKind,
        youtubeVideoId: youtubeVideoId,
        title: title,
        thumbnail: thumbnail,
        channelName: channelName,
        duration: duration,
        groupId: groupId,
        suggestedGroupName: suggestedGroupName,
        requestedGroupIcon: requestedGroupIcon,
        note: note,
      );
      _emit(_state.copyWith(isSubmitting: false));
      return true;
    } catch (e) {
      _emit(_state.copyWith(isSubmitting: false, errorMessage: e.toString()));
      return false;
    }
  }
}

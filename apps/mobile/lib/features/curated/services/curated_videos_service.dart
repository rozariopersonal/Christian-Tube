import 'package:dio/dio.dart';
import '../../../core/api/api_client.dart';
import '../../../core/models/video.dart';
import '../../../core/models/video_group.dart';

class CuratedVideosService {
  final Dio _dio;

  CuratedVideosService({Dio? dio}) : _dio = dio ?? ApiClient().dio;

  Future<List<YoutubeSearchResult>> searchYoutube(
    String query, {
    int limit = 15,
  }) async {
    final clean = query.trim();
    if (clean.isEmpty) return const [];
    final resp = await _dio.get(
      '/api/videos/search-youtube',
      queryParameters: {'q': clean, 'limit': limit},
    );
    final raw = resp.data;
    final list = raw is List ? raw : (raw['results'] ?? raw['data'] ?? []);
    return (list as List)
        .whereType<Map<String, dynamic>>()
        .map(YoutubeSearchResult.fromJson)
        .toList(growable: false);
  }

  Future<List<Video>> fetchCuratedVideos({
    String? groupId,
    bool ungrouped = false,
    String? mediaKind,
    String? query,
    int limit = 50,
    int offset = 0,
  }) async {
    final isUngrouped = ungrouped || groupId == 'UNGROUPED';
    final resp = await _dio.get(
      '/api/videos/curated',
      queryParameters: {
        if (!isUngrouped && groupId != null && groupId.isNotEmpty)
          'groupId': groupId,
        if (isUngrouped) 'ungrouped': 'true',
        if (mediaKind != null && mediaKind.isNotEmpty) 'mediaKind': mediaKind,
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
      },
    );
    final raw = resp.data;
    final list = raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);
    return (list as List)
        .whereType<Map<String, dynamic>>()
        .map(Video.fromJson)
        .toList(growable: false);
  }

  Future<Video> addCuratedVideo({
    required String urlOrId,
    required String mediaKind,
    String? groupId,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
    String? titleOverride,
  }) async {
    final resp = await _dio.post(
      '/api/videos/curated',
      data: {
        'videoUrlOrId': urlOrId.trim(),
        'mediaKind': mediaKind,
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (newGroupName != null && newGroupName.trim().isNotEmpty)
          'newGroupName': newGroupName.trim(),
        if (newGroupIconName != null && newGroupIconName.isNotEmpty)
          'newGroupIconName': newGroupIconName,
        if (newGroupIconColor != null && newGroupIconColor.isNotEmpty)
          'newGroupIconColor': newGroupIconColor,
        if (titleOverride != null && titleOverride.trim().isNotEmpty)
          'titleOverride': titleOverride.trim(),
      },
    );
    final raw = resp.data as Map<String, dynamic>;
    final videoMap = (raw['video'] as Map<String, dynamic>?) ?? raw;
    return Video.fromJson(videoMap);
  }

  Future<Video> updateCuratedVideo(
    String id, {
    String? mediaKind,
    String? groupId,
    bool clearGroup = false,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
    String? titleOverride,
  }) async {
    final resp = await _dio.patch(
      '/api/videos/curated/$id',
      data: {
        if (mediaKind != null) 'mediaKind': mediaKind,
        if (clearGroup)
          'groupId': null
        else if (groupId != null)
          'groupId': groupId,
        if (newGroupName != null && newGroupName.trim().isNotEmpty)
          'newGroupName': newGroupName.trim(),
        if (newGroupIconName != null && newGroupIconName.isNotEmpty)
          'newGroupIconName': newGroupIconName,
        if (newGroupIconColor != null && newGroupIconColor.isNotEmpty)
          'newGroupIconColor': newGroupIconColor,
        if (titleOverride != null && titleOverride.trim().isNotEmpty)
          'titleOverride': titleOverride.trim(),
      },
    );
    final raw = resp.data as Map<String, dynamic>;
    final videoMap = (raw['video'] as Map<String, dynamic>?) ?? raw;
    return Video.fromJson(videoMap);
  }

  Future<void> deleteCuratedVideo(String id) async {
    await _dio.delete('/api/videos/curated/$id');
  }

  Future<VideoRequestItem> submitVideoRequest({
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
    final resp = await _dio.post(
      '/api/videos/request',
      data: {
        'videoUrl': youtubeUrl.trim(),
        'requestedKind': mediaKind,
        if (youtubeVideoId != null && youtubeVideoId.isNotEmpty)
          'youtubeVideoId': youtubeVideoId,
        if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
        if (thumbnail != null && thumbnail.isNotEmpty) 'thumbnail': thumbnail,
        if (channelName != null && channelName.trim().isNotEmpty)
          'channelName': channelName.trim(),
        if (duration != null && duration.isNotEmpty) 'duration': duration,
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (suggestedGroupName != null && suggestedGroupName.trim().isNotEmpty)
          'requestedGroupName': suggestedGroupName.trim(),
        if (requestedGroupIcon != null && requestedGroupIcon.isNotEmpty)
          'requestedGroupIcon': requestedGroupIcon,
        if (note != null && note.trim().isNotEmpty) 'notes': note.trim(),
      },
    );
    final raw = resp.data as Map<String, dynamic>;
    final reqMap = (raw['request'] as Map<String, dynamic>?) ?? raw;
    return VideoRequestItem.fromJson(reqMap);
  }

  Future<List<VideoRequestItem>> fetchVideoRequests({
    String status = 'PENDING',
  }) async {
    final resp = await _dio.get(
      '/api/videos/requests',
      queryParameters: {'status': status},
    );
    final raw = resp.data;
    final list = raw is List ? raw : (raw['data'] ?? raw['requests'] ?? []);
    return (list as List)
        .whereType<Map<String, dynamic>>()
        .map(VideoRequestItem.fromJson)
        .toList(growable: false);
  }

  Future<void> approveVideoRequest(
    String requestId, {
    String? groupId,
    String? mediaKind,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
  }) async {
    await _dio.post(
      '/api/videos/requests/$requestId/approve',
      data: {
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (mediaKind != null && mediaKind.isNotEmpty) 'mediaKind': mediaKind,
        if (newGroupName != null && newGroupName.trim().isNotEmpty)
          'newGroupName': newGroupName.trim(),
        if (newGroupIconName != null && newGroupIconName.isNotEmpty)
          'newGroupIconName': newGroupIconName,
        if (newGroupIconColor != null && newGroupIconColor.isNotEmpty)
          'newGroupIconColor': newGroupIconColor,
      },
    );
  }

  Future<void> rejectVideoRequest(String requestId, {String? reason}) async {
    await _dio.post(
      '/api/videos/requests/$requestId/reject',
      data: {
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
  }

  Future<Video?> fetchVideoById(String id) async {
    try {
      final resp = await _dio.get('/api/videos/$id');
      if (resp.data is Map<String, dynamic>) {
        return Video.fromJson(resp.data as Map<String, dynamic>);
      }
      return null;
    } catch (_) {
      return null;
    }
  }
}

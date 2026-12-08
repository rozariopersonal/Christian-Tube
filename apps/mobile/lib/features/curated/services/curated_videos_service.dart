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
    String? mediaKind,
    String? query,
    int limit = 50,
    int offset = 0,
  }) async {
    final resp = await _dio.get(
      '/api/videos/curated',
      queryParameters: {
        'limit': limit,
        'offset': offset,
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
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
    String? category,
    String? titleOverride,
    bool syncAudio = true,
  }) async {
    final resp = await _dio.post(
      '/api/videos/curated',
      data: {
        'urlOrId': urlOrId.trim(),
        'mediaKind': mediaKind,
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (category != null && category.trim().isNotEmpty)
          'category': category.trim(),
        if (titleOverride != null && titleOverride.trim().isNotEmpty)
          'titleOverride': titleOverride.trim(),
        'syncAudio': syncAudio,
      },
    );
    return Video.fromJson(resp.data as Map<String, dynamic>);
  }

  Future<Video> updateCuratedVideo(
    String id, {
    String? mediaKind,
    String? groupId,
    bool clearGroup = false,
    String? category,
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
        if (category != null) 'category': category,
        if (titleOverride != null && titleOverride.trim().isNotEmpty)
          'titleOverride': titleOverride.trim(),
      },
    );
    return Video.fromJson(resp.data as Map<String, dynamic>);
  }

  Future<void> deleteCuratedVideo(String id) async {
    await _dio.delete('/api/videos/curated/$id');
  }

  Future<VideoRequestItem> submitVideoRequest({
    required String youtubeUrl,
    required String mediaKind,
    String? groupId,
    String? suggestedGroupName,
    String? category,
    String? note,
  }) async {
    final resp = await _dio.post(
      '/api/videos/request',
      data: {
        'youtubeUrl': youtubeUrl.trim(),
        'mediaKind': mediaKind,
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (suggestedGroupName != null && suggestedGroupName.trim().isNotEmpty)
          'suggestedGroupName': suggestedGroupName.trim(),
        if (category != null && category.trim().isNotEmpty)
          'category': category.trim(),
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      },
    );
    return VideoRequestItem.fromJson(resp.data as Map<String, dynamic>);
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
  }) async {
    await _dio.post(
      '/api/videos/requests/$requestId/approve',
      data: {
        if (groupId != null && groupId.isNotEmpty) 'groupId': groupId,
        if (mediaKind != null && mediaKind.isNotEmpty) 'mediaKind': mediaKind,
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

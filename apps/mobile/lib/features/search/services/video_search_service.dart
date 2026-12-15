import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../../../core/models/short.dart';
import '../../../core/models/video.dart';
import '../models/video_search_models.dart';

/// API adapter for Video & Shorts search (`GET /api/search`).
class VideoSearchService {
  final ApiClient _apiClient;

  VideoSearchService({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  Future<List<Video>> searchVideos({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    CancelToken? cancelToken,
  }) async {
    final rows = await _fetchRaw(
      query: query,
      type: 'VIDEO',
      sort: sort,
      limit: limit,
      offset: offset,
      cancelToken: cancelToken,
    );
    return rows.map(Video.fromJson).toList(growable: false);
  }

  Future<List<Short>> searchShorts({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    CancelToken? cancelToken,
  }) async {
    final rows = await _fetchRaw(
      query: query,
      type: 'SHORT',
      sort: sort,
      limit: limit,
      offset: offset,
      cancelToken: cancelToken,
    );
    return rows.map(Short.fromJson).toList(growable: false);
  }

  Future<List<Map<String, dynamic>>> _fetchRaw({
    required String query,
    required String type,
    required VideoSearchSort sort,
    required int limit,
    required int offset,
    CancelToken? cancelToken,
  }) async {
    final response = await _apiClient.dio.get(
      '/api/search',
      queryParameters: {
        'q': query,
        'type': type,
        'sort': sort.apiValue,
        'limit': limit,
        'offset': offset,
      },
      cancelToken: cancelToken,
    );

    if (response.statusCode == 200 && response.data != null) {
      final dynamic raw = response.data;
      final List<dynamic> list = raw is List
          ? raw
          : (raw is Map
              ? (raw['videos'] ?? raw['data'] ?? const [])
              : const []);
      return list.whereType<Map<String, dynamic>>().toList(growable: false);
    }
    return const [];
  }
}

import 'package:dio/dio.dart';

import '../config/app_config.dart';
import '../models/video.dart';

bool canAskAiAboutVideo(
  String activeVideoId,
  Video? loadedVideo,
  String? liveConfirmedVideoId,
) =>
    loadedVideo?.id == activeVideoId &&
    (loadedVideo?.hasCaptions == true || liveConfirmedVideoId == activeVideoId);

/// Public metadata endpoint; no auth-refresh interceptors or automatic retries.
Future<bool> fetchVideoCaptionStatus(String videoId, {Dio? client}) async {
  if (!RegExp(r'^[A-Za-z0-9_-]{11}$').hasMatch(videoId)) return false;
  final dio = client ?? Dio(BaseOptions(
    baseUrl: AppConfig.apiBaseUrl,
    connectTimeout: const Duration(seconds: 8),
    receiveTimeout: const Duration(seconds: 15),
  ));
  try {
    final result = await dio.post<dynamic>(
      '/api/videos/caption-status',
      data: {'videoIds': [videoId]},
    );
    final data = result.data;
    if (data is! Map) return false;
    final captionsById = data['captionsById'];
    return captionsById is Map && captionsById[videoId] == true;
  } catch (_) {
    return false;
  } finally {
    if (client == null) dio.close();
  }
}

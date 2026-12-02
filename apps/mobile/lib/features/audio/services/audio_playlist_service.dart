import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../../../core/api/api_client.dart';
import '../models/user_playlist_model.dart';

/// Unified Audio + Video playlist client talking to `/api/user/playlists`.
///
/// Supports full CRUD, mixed audio/video item add/remove, and item reordering
/// while maintaining backward compatibility with video-only playlist payloads.
class AudioPlaylistService {
  static final AudioPlaylistService instance = AudioPlaylistService._internal();
  factory AudioPlaylistService({Dio? dio}) =>
      dio != null ? AudioPlaylistService._internal(dio: dio) : instance;

  final Dio _dio;

  AudioPlaylistService._internal({Dio? dio}) : _dio = dio ?? ApiClient().dio;

  @visibleForTesting
  AudioPlaylistService.forTesting({required Dio dio}) : _dio = dio;

  /// Lists all user playlists (`GET /api/user/playlists`).
  Future<List<UserPlaylistModel>> listPlaylists() async {
    final res = await _dio.get('/api/user/playlists');
    if (res.statusCode == 200 && res.data != null) {
      final raw = res.data;
      final list = raw is List
          ? raw
          : (raw is Map
              ? (raw['playlists'] as List? ?? raw['data'] as List? ?? const [])
              : const []);
      return list
          .whereType<Map>()
          .map((e) => UserPlaylistModel.fromJson(Map<String, dynamic>.from(e)))
          .where((p) => !p.isDeleted)
          .toList(growable: false);
    }
    return const [];
  }

  /// Fetches a single playlist with its ordered items
  /// (`GET /api/user/playlists/:id`).
  Future<UserPlaylistModel?> getPlaylist(String playlistId) async {
    if (playlistId.isEmpty) return null;
    final res = await _dio.get('/api/user/playlists/$playlistId');
    if (res.statusCode == 200 && res.data is Map) {
      final map = Map<String, dynamic>.from(res.data as Map);
      final inner =
          map['data'] is Map ? Map<String, dynamic>.from(map['data']) : map;
      return UserPlaylistModel.fromJson(inner);
    }
    return null;
  }

  /// Creates a new unified playlist (`POST /api/user/playlists`).
  Future<UserPlaylistModel?> createPlaylist({
    required String title,
    String? description,
    String? id,
    int? clientUpdatedAt,
  }) async {
    final res = await _dio.post(
      '/api/user/playlists',
      data: {
        if (id != null && id.isNotEmpty) 'id': id,
        'title': title.trim(),
        if (description != null) 'description': description.trim(),
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    if ((res.statusCode == 200 || res.statusCode == 201) && res.data is Map) {
      final map = Map<String, dynamic>.from(res.data as Map);
      final inner =
          map['data'] is Map ? Map<String, dynamic>.from(map['data']) : map;
      return UserPlaylistModel.fromJson(inner);
    }
    return null;
  }

  /// Updates playlist metadata (`PATCH /api/user/playlists/:id`).
  Future<UserPlaylistModel?> updatePlaylist(
    String playlistId, {
    String? title,
    String? description,
    int? clientUpdatedAt,
  }) async {
    if (playlistId.isEmpty) return null;
    final res = await _dio.patch(
      '/api/user/playlists/$playlistId',
      data: {
        if (title != null) 'title': title.trim(),
        if (description != null) 'description': description.trim(),
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    if (res.statusCode == 200 && res.data is Map) {
      final map = Map<String, dynamic>.from(res.data as Map);
      final inner =
          map['data'] is Map ? Map<String, dynamic>.from(map['data']) : map;
      return UserPlaylistModel.fromJson(inner);
    }
    return null;
  }

  /// Deletes a playlist (`DELETE /api/user/playlists/:id`).
  Future<bool> deletePlaylist(
    String playlistId, {
    int? clientUpdatedAt,
  }) async {
    if (playlistId.isEmpty) return false;
    final res = await _dio.delete(
      '/api/user/playlists/$playlistId',
      queryParameters: {
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    return res.statusCode == 200 || res.statusCode == 204;
  }

  /// Adds an audio track or video item to a playlist
  /// (`POST /api/user/playlists/:id/items`).
  Future<UserPlaylistModel?> addItem(
    String playlistId, {
    required String mediaType,
    required String mediaId,
    Map<String, dynamic>? snapshot,
    int? clientUpdatedAt,
  }) async {
    if (playlistId.isEmpty || mediaId.isEmpty) return null;
    final normalizedType = mediaType.trim().toLowerCase() == 'audio'
        ? 'audio'
        : 'video';
    final res = await _dio.post(
      '/api/user/playlists/$playlistId/items',
      data: {
        'mediaType': normalizedType,
        'mediaId': mediaId,
        if (normalizedType == 'video') 'videoId': mediaId,
        if (normalizedType == 'audio') 'trackId': mediaId,
        if (snapshot != null) 'snapshot': snapshot,
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    if ((res.statusCode == 200 || res.statusCode == 201) && res.data is Map) {
      final map = Map<String, dynamic>.from(res.data as Map);
      final inner =
          map['data'] is Map ? Map<String, dynamic>.from(map['data']) : map;
      return UserPlaylistModel.fromJson(inner);
    }
    return null;
  }

  /// Removes an audio or video item from a playlist
  /// (`DELETE /api/user/playlists/:id/items/:mediaId`).
  Future<bool> removeItem(
    String playlistId, {
    required String mediaId,
    String? mediaType,
    int? clientUpdatedAt,
  }) async {
    if (playlistId.isEmpty || mediaId.isEmpty) return false;
    final res = await _dio.delete(
      '/api/user/playlists/$playlistId/items/$mediaId',
      queryParameters: {
        if (mediaType != null && mediaType.isNotEmpty) 'mediaType': mediaType,
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    return res.statusCode == 200 || res.statusCode == 204;
  }

  /// Reorders mixed Audio & Video items in a playlist
  /// (`PUT /api/user/playlists/:id/items/reorder`).
  Future<UserPlaylistModel?> reorderItems(
    String playlistId,
    List<UserPlaylistItemModel> orderedItems, {
    int? clientUpdatedAt,
  }) async {
    if (playlistId.isEmpty) return null;
    final res = await _dio.put(
      '/api/user/playlists/$playlistId/items/reorder',
      data: {
        'items': orderedItems
            .map((item) => {
                  'mediaType': item.mediaType,
                  'mediaId': item.mediaId,
                  if (item.isVideo) 'videoId': item.mediaId,
                  if (item.isAudio) 'trackId': item.mediaId,
                })
            .toList(),
        'videoIds': orderedItems
            .where((item) => item.isVideo)
            .map((item) => item.mediaId)
            .toList(),
        'clientUpdatedAt':
            clientUpdatedAt ?? DateTime.now().toUtc().millisecondsSinceEpoch,
      },
    );
    if (res.statusCode == 200 && res.data is Map) {
      final map = Map<String, dynamic>.from(res.data as Map);
      final inner =
          map['data'] is Map ? Map<String, dynamic>.from(map['data']) : map;
      return UserPlaylistModel.fromJson(inner);
    }
    return null;
  }
}

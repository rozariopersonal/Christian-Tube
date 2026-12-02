import 'package:flutter/foundation.dart';
import 'audio_track.dart';

/// A single item inside a unified Audio + Video user playlist.
@immutable
class UserPlaylistItemModel {
  final String id;

  /// `'audio'` or `'video'`.
  final String mediaType;

  /// Canonical media identifier (trackId for audio, videoId for video).
  final String mediaId;
  final String? videoId;
  final String? trackId;
  final String title;
  final String? subtitle;
  final String? thumbnailUrl;
  final int durationSeconds;
  final int position;
  final DateTime? addedAt;
  final AudioTrack? trackSnapshot;
  final Map<String, dynamic>? payload;

  const UserPlaylistItemModel({
    required this.id,
    required this.mediaType,
    required this.mediaId,
    this.videoId,
    this.trackId,
    this.title = '',
    this.subtitle,
    this.thumbnailUrl,
    this.durationSeconds = 0,
    this.position = 0,
    this.addedAt,
    this.trackSnapshot,
    this.payload,
  });

  bool get isAudio => mediaType == 'audio';
  bool get isVideo => mediaType == 'video';

  static DateTime? _parseDate(dynamic raw) {
    if (raw is String) return DateTime.tryParse(raw)?.toUtc();
    if (raw is num) {
      return DateTime.fromMillisecondsSinceEpoch(raw.toInt(), isUtc: true);
    }
    return null;
  }

  factory UserPlaylistItemModel.fromJson(Map<String, dynamic> json) {
    final rawTrackId = json['trackId'] as String?;
    final rawVideoId = json['videoId'] as String?;
    final explicitType = (json['mediaType'] as String?)?.trim().toLowerCase();
    final mediaType = explicitType == 'audio' || explicitType == 'video'
        ? explicitType!
        : (rawTrackId != null && rawTrackId.isNotEmpty ? 'audio' : 'video');

    final videoMap = json['video'] is Map
        ? Map<String, dynamic>.from(json['video'] as Map)
        : null;
    final trackMap = json['track'] is Map
        ? Map<String, dynamic>.from(json['track'] as Map)
        : (json['trackSnapshot'] is Map
            ? Map<String, dynamic>.from(json['trackSnapshot'] as Map)
            : null);

    final mediaId = (json['mediaId'] as String?) ??
        (mediaType == 'audio'
            ? (rawTrackId ?? trackMap?['id']?.toString() ?? '')
            : (rawVideoId ?? videoMap?['id']?.toString() ?? ''));

    final parsedTrack =
        trackMap != null ? AudioTrack.fromJson(trackMap) : null;

    final title = (json['title'] as String?) ??
        parsedTrack?.title ??
        videoMap?['title']?.toString() ??
        '';
    final subtitle = (json['subtitle'] as String?) ??
        parsedTrack?.seriesTitle ??
        videoMap?['channelTitle']?.toString();
    final thumbnailUrl = (json['thumbnailUrl'] as String?) ??
        parsedTrack?.displayImageUrl ??
        videoMap?['thumbnailUrl']?.toString() ??
        videoMap?['thumbnail']?.toString();
    final durationSeconds = (json['durationSeconds'] as num?)?.toInt() ??
        parsedTrack?.durationSeconds ??
        (videoMap?['durationSeconds'] as num?)?.toInt() ??
        0;

    return UserPlaylistItemModel(
      id: (json['id'] as String?) ?? '$mediaType:$mediaId',
      mediaType: mediaType,
      mediaId: mediaId,
      videoId: mediaType == 'video' ? (rawVideoId ?? mediaId) : rawVideoId,
      trackId: mediaType == 'audio' ? (rawTrackId ?? mediaId) : rawTrackId,
      title: title,
      subtitle: subtitle,
      thumbnailUrl: thumbnailUrl,
      durationSeconds: durationSeconds,
      position: (json['position'] as num?)?.toInt() ??
          (json['order'] as num?)?.toInt() ??
          0,
      addedAt: _parseDate(json['addedAt'] ?? json['createdAt']),
      trackSnapshot: parsedTrack,
      payload: json['payload'] is Map
          ? Map<String, dynamic>.from(json['payload'] as Map)
          : videoMap,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'mediaType': mediaType,
        'mediaId': mediaId,
        if (videoId != null) 'videoId': videoId,
        if (trackId != null) 'trackId': trackId,
        'title': title,
        if (subtitle != null) 'subtitle': subtitle,
        if (thumbnailUrl != null) 'thumbnailUrl': thumbnailUrl,
        'durationSeconds': durationSeconds,
        'position': position,
        if (addedAt != null) 'addedAt': addedAt!.toIso8601String(),
        if (trackSnapshot != null) 'trackSnapshot': trackSnapshot!.toJson(),
        if (payload != null) 'payload': payload,
      };

  UserPlaylistItemModel copyWith({
    String? id,
    String? mediaType,
    String? mediaId,
    String? videoId,
    String? trackId,
    String? title,
    String? subtitle,
    String? thumbnailUrl,
    int? durationSeconds,
    int? position,
    DateTime? addedAt,
    AudioTrack? trackSnapshot,
    Map<String, dynamic>? payload,
  }) {
    return UserPlaylistItemModel(
      id: id ?? this.id,
      mediaType: mediaType ?? this.mediaType,
      mediaId: mediaId ?? this.mediaId,
      videoId: videoId ?? this.videoId,
      trackId: trackId ?? this.trackId,
      title: title ?? this.title,
      subtitle: subtitle ?? this.subtitle,
      thumbnailUrl: thumbnailUrl ?? this.thumbnailUrl,
      durationSeconds: durationSeconds ?? this.durationSeconds,
      position: position ?? this.position,
      addedAt: addedAt ?? this.addedAt,
      trackSnapshot: trackSnapshot ?? this.trackSnapshot,
      payload: payload ?? this.payload,
    );
  }
}

/// Unified Audio + Video user playlist returned by `/api/user/playlists`.
@immutable
class UserPlaylistModel {
  final String id;
  final String title;
  final String? description;
  final String? coverUrl;
  final List<UserPlaylistItemModel> items;
  final int itemCount;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final bool isDeleted;

  const UserPlaylistModel({
    required this.id,
    required this.title,
    this.description,
    this.coverUrl,
    this.items = const [],
    int? itemCount,
    this.createdAt,
    this.updatedAt,
    this.isDeleted = false,
  }) : itemCount = itemCount ?? items.length;

  int get audioCount => items.where((i) => i.isAudio).length;
  int get videoCount => items.where((i) => i.isVideo).length;

  static DateTime? _parseDate(dynamic raw) {
    if (raw is String) return DateTime.tryParse(raw)?.toUtc();
    if (raw is num) {
      return DateTime.fromMillisecondsSinceEpoch(raw.toInt(), isUtc: true);
    }
    return null;
  }

  factory UserPlaylistModel.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List?) ??
        (json['videos'] as List?) ??
        const [];
    final items = rawItems
        .whereType<Map>()
        .map((e) => UserPlaylistItemModel.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    return UserPlaylistModel(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      description: json['description'] as String?,
      coverUrl: (json['coverUrl'] as String?) ??
          (items.isNotEmpty ? items.first.thumbnailUrl : null),
      items: items,
      itemCount: (json['itemCount'] as num?)?.toInt() ?? items.length,
      createdAt: _parseDate(json['createdAt']),
      updatedAt: _parseDate(json['updatedAt'] ?? json['clientUpdatedAt']),
      isDeleted: json['isDeleted'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        if (description != null) 'description': description,
        if (coverUrl != null) 'coverUrl': coverUrl,
        'items': items.map((i) => i.toJson()).toList(),
        'itemCount': itemCount,
        if (createdAt != null) 'createdAt': createdAt!.toIso8601String(),
        if (updatedAt != null) 'updatedAt': updatedAt!.toIso8601String(),
        if (isDeleted) 'isDeleted': isDeleted,
      };

  UserPlaylistModel copyWith({
    String? id,
    String? title,
    String? description,
    String? coverUrl,
    List<UserPlaylistItemModel>? items,
    int? itemCount,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool? isDeleted,
  }) {
    final nextItems = items ?? this.items;
    return UserPlaylistModel(
      id: id ?? this.id,
      title: title ?? this.title,
      description: description ?? this.description,
      coverUrl: coverUrl ?? this.coverUrl,
      items: nextItems,
      itemCount: itemCount ?? nextItems.length,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      isDeleted: isDeleted ?? this.isDeleted,
    );
  }
}

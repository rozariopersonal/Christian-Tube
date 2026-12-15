import 'package:flutter/material.dart';
import '../theme/app_tokens.dart';
import 'short.dart';

enum ShortCreationStatus {
  submitted,
  published,
  failed,
}

enum ShortsFramingMode {
  portrait9x16, // 9:16 Vertical Short (Direct Panning & Zero Margins)
  landscape16x9, // 16:9 Original Widescreen
}

class LocalShortItem {
  static const Object _unset = Object();

  final String id;
  final String sourceVideoId;
  final String sourceVideoTitle;
  final String? sourceVideoThumbnail;
  final String? sourceChannelId;
  final String? sourceChannelName;
  final String? sourceChannelThumbnail;
  final String? language;
  final String title;
  final String creatorName;
  final String creatorEmail;
  final double clipStartTime;
  final double clipEndTime;
  final double duration;
  final double cropOffsetX; // -1.0 (Left) to +1.0 (Right), 0.0 (Center)
  final ShortsFramingMode framingMode;
  final ShortCreationStatus status;
  final String? errorMessage;
  final String? youtubeVideoId;
  final DateTime createdAt;

  const LocalShortItem({
    required this.id,
    required this.sourceVideoId,
    required this.sourceVideoTitle,
    this.sourceVideoThumbnail,
    this.sourceChannelId,
    this.sourceChannelName,
    this.sourceChannelThumbnail,
    this.language,
    required this.title,
    required this.creatorName,
    required this.creatorEmail,
    required this.clipStartTime,
    required this.clipEndTime,
    required this.duration,
    this.cropOffsetX = 0.0,
    this.framingMode = ShortsFramingMode.portrait9x16,
    this.status = ShortCreationStatus.submitted,
    this.errorMessage,
    this.youtubeVideoId,
    required this.createdAt,
  });

  static ShortCreationStatus statusFromApi(String? raw) {
    final normalized = raw?.trim().toUpperCase() ?? '';
    switch (normalized) {
      case 'PUBLISHED':
        return ShortCreationStatus.published;
      case 'FAILED':
        return ShortCreationStatus.failed;
      case 'PENDING':
      case 'PROCESSING':
      case 'UPLOADING':
      case 'QUOTA_DEFERRED':
      case 'SUBMITTED':
      default:
        return ShortCreationStatus.submitted;
    }
  }

  static ShortsFramingMode _framingModeFromJson(dynamic raw) {
    final normalized = raw?.toString().trim().toLowerCase() ?? '';
    if (normalized == 'landscape16x9' || normalized == 'landscape_16x9') {
      return ShortsFramingMode.landscape16x9;
    }
    return ShortsFramingMode.portrait9x16;
  }

  LocalShortItem copyWith({
    String? id,
    String? sourceVideoId,
    String? sourceVideoTitle,
    Object? sourceVideoThumbnail = _unset,
    Object? sourceChannelId = _unset,
    Object? sourceChannelName = _unset,
    Object? sourceChannelThumbnail = _unset,
    Object? language = _unset,
    String? title,
    String? creatorName,
    String? creatorEmail,
    double? clipStartTime,
    double? clipEndTime,
    double? duration,
    double? cropOffsetX,
    ShortsFramingMode? framingMode,
    ShortCreationStatus? status,
    Object? errorMessage = _unset,
    Object? youtubeVideoId = _unset,
    DateTime? createdAt,
  }) {
    return LocalShortItem(
      id: id ?? this.id,
      sourceVideoId: sourceVideoId ?? this.sourceVideoId,
      sourceVideoTitle: sourceVideoTitle ?? this.sourceVideoTitle,
      sourceVideoThumbnail: identical(sourceVideoThumbnail, _unset)
          ? this.sourceVideoThumbnail
          : sourceVideoThumbnail as String?,
      sourceChannelId: identical(sourceChannelId, _unset)
          ? this.sourceChannelId
          : sourceChannelId as String?,
      sourceChannelName: identical(sourceChannelName, _unset)
          ? this.sourceChannelName
          : sourceChannelName as String?,
      sourceChannelThumbnail: identical(sourceChannelThumbnail, _unset)
          ? this.sourceChannelThumbnail
          : sourceChannelThumbnail as String?,
      language:
          identical(language, _unset) ? this.language : language as String?,
      title: title ?? this.title,
      creatorName: creatorName ?? this.creatorName,
      creatorEmail: creatorEmail ?? this.creatorEmail,
      clipStartTime: clipStartTime ?? this.clipStartTime,
      clipEndTime: clipEndTime ?? this.clipEndTime,
      duration: duration ?? this.duration,
      cropOffsetX: cropOffsetX ?? this.cropOffsetX,
      framingMode: framingMode ?? this.framingMode,
      status: status ?? this.status,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      youtubeVideoId: identical(youtubeVideoId, _unset)
          ? this.youtubeVideoId
          : youtubeVideoId as String?,
      createdAt: createdAt ?? this.createdAt,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'sourceVideoId': sourceVideoId,
      'sourceVideoTitle': sourceVideoTitle,
      'sourceVideoThumbnail': sourceVideoThumbnail,
      'sourceChannelId': sourceChannelId,
      'sourceChannelName': sourceChannelName,
      'sourceChannelThumbnail': sourceChannelThumbnail,
      'language': language,
      'title': title,
      'creatorName': creatorName,
      'creatorEmail': creatorEmail,
      'clipStartTime': clipStartTime,
      'clipEndTime': clipEndTime,
      'duration': duration,
      'cropOffsetX': cropOffsetX,
      'framingMode': framingMode.name,
      'status': status.name,
      'errorMessage': errorMessage,
      'youtubeVideoId': youtubeVideoId,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  factory LocalShortItem.fromJson(Map<String, dynamic> json) {
    final start = (json['clipStartTime'] as num?)?.toDouble() ?? 0.0;
    final end = (json['clipEndTime'] as num?)?.toDouble() ?? 60.0;
    final rawDuration = (json['duration'] ?? json['durationSeconds']) as num?;
    final computedDuration = rawDuration?.toDouble() ??
        (end > start ? (end - start) : 60.0);

    final rawStatus = json['status']?.toString();
    final ShortCreationStatus parsedStatus =
        (rawStatus != null && rawStatus.trim().isNotEmpty)
            ? statusFromApi(rawStatus)
            : (json['isPublished'] == true
                ? ShortCreationStatus.published
                : ShortCreationStatus.submitted);

    final rawId = (json['id'] ?? '').toString();
    final rawYtId = json['youtubeVideoId']?.toString();
    final resolvedYtId = (rawYtId != null && rawYtId.isNotEmpty)
        ? rawYtId
        : (json['isPublished'] == true && rawId.isNotEmpty ? rawId : null);

    final rawCreated = json['createdAt'] ?? json['publishedAt'];
    final parsedCreatedAt = rawCreated != null
        ? DateTime.tryParse(rawCreated.toString()) ?? DateTime.now()
        : DateTime.now();

    return LocalShortItem(
      id: rawId,
      sourceVideoId: (json['sourceVideoId'] ?? '').toString(),
      sourceVideoTitle: (json['sourceVideoTitle'] ?? json['title'])?.toString() ??
          'Sermon Clip',
      sourceVideoThumbnail:
          (json['sourceVideoThumbnail'] ??
                  json['thumbnailUrl'] ??
                  json['thumbnail'])
              ?.toString(),
      sourceChannelId: json['sourceChannelId']?.toString(),
      sourceChannelName: json['sourceChannelName']?.toString(),
      sourceChannelThumbnail: json['sourceChannelThumbnail']?.toString(),
      language: json['language']?.toString(),
      title: json['title']?.toString() ?? 'Short Clip',
      creatorName: json['creatorName']?.toString() ?? 'Anonymous',
      creatorEmail:
          (json['creatorEmail'] ?? json['userEmail'])?.toString() ?? '',
      clipStartTime: start,
      clipEndTime: end,
      duration: computedDuration,
      cropOffsetX: (json['cropOffsetX'] as num?)?.toDouble() ?? 0.0,
      framingMode: _framingModeFromJson(json['framingMode']),
      status: parsedStatus,
      errorMessage: json['errorMessage']?.toString(),
      youtubeVideoId: resolvedYtId,
      createdAt: parsedCreatedAt,
    );
  }

  /// Resolves the semantic color for this contribution's status using theme
  /// tokens and [ColorScheme].
  Color resolveStatusColor(BuildContext context) {
    switch (status) {
      case ShortCreationStatus.submitted:
        return context.tokens.watchLater;
      case ShortCreationStatus.published:
        return context.accent;
      case ShortCreationStatus.failed:
        return Theme.of(context).colorScheme.error;
    }
  }

  IconData get statusIcon {
    switch (status) {
      case ShortCreationStatus.submitted:
        return Icons.schedule_rounded;
      case ShortCreationStatus.published:
        return Icons.verified_rounded;
      case ShortCreationStatus.failed:
        return Icons.error_outline_rounded;
    }
  }

  String get statusStageName {
    switch (status) {
      case ShortCreationStatus.submitted:
        return 'Submitted';
      case ShortCreationStatus.published:
        return 'Published';
      case ShortCreationStatus.failed:
        return 'Failed';
    }
  }

  String get statusLabel {
    switch (status) {
      case ShortCreationStatus.submitted:
        return 'Submitted';
      case ShortCreationStatus.published:
        return 'Published';
      case ShortCreationStatus.failed:
        return 'Failed';
    }
  }

  String get statusDisplay {
    switch (status) {
      case ShortCreationStatus.submitted:
        return 'Submitted for processing';
      case ShortCreationStatus.published:
        return 'Published & Live';
      case ShortCreationStatus.failed:
        return (errorMessage != null && errorMessage!.trim().isNotEmpty)
            ? errorMessage!
            : 'Processing failed';
    }
  }

  bool get isPlayable =>
      status == ShortCreationStatus.published &&
      youtubeVideoId != null &&
      youtubeVideoId!.isNotEmpty;

  Short toShort() {
    final vidId = youtubeVideoId ?? id;
    final durSec = duration.toInt();
    final mins = durSec ~/ 60;
    final secs = (durSec % 60).toString().padLeft(2, '0');
    return Short(
      id: vidId,
      title: title,
      videoUrl: 'https://youtube.com/shorts/$vidId',
      thumbnailUrl: sourceVideoThumbnail ??
          'https://img.youtube.com/vi/$sourceVideoId/hqdefault.jpg',
      channelId: sourceChannelId ?? '',
      channelTitle: sourceChannelName ?? '',
      channelAvatarUrl: sourceChannelThumbnail,
      publishedAt: createdAt,
      duration: '$mins:$secs',
      durationSeconds: durSec,
      type: 'SHORT',
      sourceVideoId: sourceVideoId,
      clipStartTime: clipStartTime,
      clipEndTime: clipEndTime,
      cropOffsetX: cropOffsetX,
      creatorName: creatorName,
      creatorEmail: creatorEmail,
    );
  }
}

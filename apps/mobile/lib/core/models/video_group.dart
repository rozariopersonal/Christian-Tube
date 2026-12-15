class VideoGroup {
  final String id;
  final String name;
  final String? description;
  final String? iconName;
  final String? iconColor;
  final String? coverUrl;
  final bool isActive;
  final int sortOrder;
  final int videoCount;
  final int shortCount;
  final int songCount;
  final int totalCount;

  const VideoGroup({
    required this.id,
    required this.name,
    this.description,
    this.iconName,
    this.iconColor,
    this.coverUrl,
    this.isActive = true,
    this.sortOrder = 0,
    this.videoCount = 0,
    this.shortCount = 0,
    this.songCount = 0,
    this.totalCount = 0,
  });

  factory VideoGroup.fromJson(Map<String, dynamic> json) {
    return VideoGroup(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      description: json['description'] as String?,
      iconName: json['iconName'] as String?,
      iconColor: json['iconColor'] as String?,
      coverUrl: json['coverUrl'] as String?,
      isActive: json['isActive'] as bool? ?? true,
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
      videoCount: (json['videoCount'] as num?)?.toInt() ?? 0,
      shortCount: (json['shortCount'] as num?)?.toInt() ?? 0,
      songCount: (json['songCount'] as num?)?.toInt() ?? 0,
      totalCount: (json['totalCount'] as num?)?.toInt() ??
          ((json['_count'] is Map)
              ? ((json['_count']['videos'] as num?)?.toInt() ?? 0)
              : 0),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        if (description != null) 'description': description,
        if (iconName != null) 'iconName': iconName,
        if (iconColor != null) 'iconColor': iconColor,
        if (coverUrl != null) 'coverUrl': coverUrl,
        'isActive': isActive,
        'sortOrder': sortOrder,
        'videoCount': videoCount,
        'shortCount': shortCount,
        'songCount': songCount,
        'totalCount': totalCount,
      };
}

class YoutubeSearchResult {
  final String id;
  final String title;
  final String channelName;
  final String? channelId;
  final String? channelThumbnail;
  final String thumbnail;
  final String? duration;
  final bool isShort;
  final String? mediaKindHint;
  final String? url;
  final bool isExisting;
  final String? existingMediaKind;
  final String? existingGroupId;
  final String? existingGroupName;
  final String? existingChannelName;
  final bool isPending;
  final String? pendingKind;
  final bool isChannelSynced;

  const YoutubeSearchResult({
    required this.id,
    required this.title,
    required this.channelName,
    this.channelId,
    this.channelThumbnail,
    required this.thumbnail,
    this.duration,
    this.isShort = false,
    this.mediaKindHint,
    this.url,
    this.isExisting = false,
    this.existingMediaKind,
    this.existingGroupId,
    this.existingGroupName,
    this.existingChannelName,
    this.isPending = false,
    this.pendingKind,
    this.isChannelSynced = false,
  });

  factory YoutubeSearchResult.fromJson(Map<String, dynamic> json) {
    final id = (json['id'] ?? json['videoId'] ?? '').toString();
    final isShort =
        json['isShort'] == true || json['videoType']?.toString() == 'SHORT';
    return YoutubeSearchResult(
      id: id,
      title: (json['title'] ?? '').toString(),
      channelName: (json['channelName'] ?? json['channelTitle'] ?? 'YouTube')
          .toString(),
      channelId: json['channelId'] as String?,
      channelThumbnail: json['channelThumbnail'] as String?,
      thumbnail: (json['thumbnail'] ??
              (id.isNotEmpty
                  ? 'https://i.ytimg.com/vi/$id/hqdefault.jpg'
                  : ''))
          .toString(),
      duration: json['duration'] as String?,
      isShort: isShort,
      mediaKindHint: json['mediaKindHint'] as String? ??
          (isShort ? 'SHORT' : 'VIDEO'),
      url: json['url'] as String?,
      isExisting: json['isExisting'] == true,
      existingMediaKind: json['existingMediaKind'] as String?,
      existingGroupId: json['existingGroupId'] as String?,
      existingGroupName: json['existingGroupName'] as String?,
      existingChannelName: json['existingChannelName'] as String?,
      isPending: json['isPending'] == true,
      pendingKind: json['pendingKind'] as String?,
      isChannelSynced: json['isChannelSynced'] == true,
    );
  }
}

class VideoRequestItem {
  final String id;
  final String youtubeUrl;
  final String? videoId;
  final String? title;
  final String? thumbnail;
  final String? channelName;
  final String? duration;
  final String mediaKind;
  final String? groupId;
  final String? suggestedGroupName;
  final String? requestedGroupIcon;
  final String? category;
  final String? note;
  final String status;
  final String? requesterName;
  final String? requesterEmail;
  final DateTime createdAt;

  const VideoRequestItem({
    required this.id,
    required this.youtubeUrl,
    this.videoId,
    this.title,
    this.thumbnail,
    this.channelName,
    this.duration,
    this.mediaKind = 'VIDEO',
    this.groupId,
    this.suggestedGroupName,
    this.requestedGroupIcon,
    this.category,
    this.note,
    required this.status,
    this.requesterName,
    this.requesterEmail,
    required this.createdAt,
  });

  factory VideoRequestItem.fromJson(Map<String, dynamic> json) {
    final requester = json['requestedBy'] as Map<String, dynamic>?;
    final submittedBy = json['submittedBy'] as String?;
    return VideoRequestItem(
      id: (json['id'] ?? '').toString(),
      youtubeUrl: (json['videoUrl'] ?? json['youtubeUrl'] ?? '').toString(),
      videoId: (json['youtubeVideoId'] ?? json['videoId']) as String?,
      title: json['title'] as String?,
      thumbnail: json['thumbnail'] as String?,
      channelName: json['channelName'] as String?,
      duration: json['duration'] as String?,
      mediaKind:
          (json['requestedKind'] ?? json['mediaKind'] ?? 'VIDEO').toString(),
      groupId: json['groupId'] as String?,
      suggestedGroupName:
          (json['requestedGroupName'] ?? json['suggestedGroupName']) as String?,
      requestedGroupIcon: json['requestedGroupIcon'] as String?,
      category: json['category'] as String?,
      note: (json['notes'] ?? json['note']) as String?,
      status: (json['status'] ?? 'PENDING').toString(),
      requesterName: requester?['name'] as String?,
      requesterEmail: (requester?['email'] as String?) ?? submittedBy,
      createdAt: DateTime.tryParse((json['createdAt'] ?? '').toString()) ??
          DateTime.now(),
    );
  }
}

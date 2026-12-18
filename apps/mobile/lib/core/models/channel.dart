class Channel {
  final String id;
  final String title;
  final String? description;
  final String avatarUrl;
  final String? bannerUrl;
  final int subscriberCount;
  final int videoCount;
  final bool isSubscribed;
  final String? language;
  final List<String>? languages;

  List<String> get languageCodes => languages ?? [if (language != null) language!];
  final bool hasShorts;
  final bool isActive;

  String get name => title;
  String get thumbnail => avatarUrl;
  bool get isFollowed => isSubscribed;

  const Channel({
    required this.id,
    required this.title,
    this.description,
    required this.avatarUrl,
    this.bannerUrl,
    this.subscriberCount = 0,
    this.videoCount = 0,
    this.isSubscribed = false,
    this.language,
    this.languages,
    this.hasShorts = false,
    this.isActive = true,
  });

  Channel copyWith({
    String? id,
    String? title,
    String? description,
    String? avatarUrl,
    String? bannerUrl,
    int? subscriberCount,
    int? videoCount,
    bool? isSubscribed,
    bool? isFollowed,
    String? language,
    List<String>? languages,
    bool? hasShorts,
    bool? isActive,
  }) {
    return Channel(
      id: id ?? this.id,
      title: title ?? this.title,
      description: description ?? this.description,
      avatarUrl: avatarUrl ?? this.avatarUrl,
      bannerUrl: bannerUrl ?? this.bannerUrl,
      subscriberCount: subscriberCount ?? this.subscriberCount,
      videoCount: videoCount ?? this.videoCount,
      isSubscribed: isFollowed ?? isSubscribed ?? this.isSubscribed,
      language: language ?? this.language,
      languages: languages ?? this.languages,
      hasShorts: hasShorts ?? this.hasShorts,
      isActive: isActive ?? this.isActive,
    );
  }

  factory Channel.fromJson(Map<String, dynamic> json) {
    int parsedSubs = 0;
    if (json['subscriberCount'] is int) {
      parsedSubs = json['subscriberCount'];
    } else if (json['subscriberCount'] != null) {
      parsedSubs = int.tryParse(json['subscriberCount'].toString()) ?? 0;
    } else if (json['subscriber_count'] != null) {
      parsedSubs = int.tryParse(json['subscriber_count'].toString()) ?? 0;
    }

    int parsedVideos = 0;
    if (json['videoCount'] is int) {
      parsedVideos = json['videoCount'];
    } else if (json['videoCount'] != null) {
      parsedVideos = int.tryParse(json['videoCount'].toString()) ?? 0;
    } else if (json['video_count'] != null) {
      parsedVideos = int.tryParse(json['video_count'].toString()) ?? 0;
    }

    final rawHasShorts = json['hasShorts'] ?? json['has_shorts'];
    final bool hasShorts = rawHasShorts == true ||
        rawHasShorts == 1 ||
        rawHasShorts == 'true' ||
        rawHasShorts == '1' ||
        (json['shortsCount'] != null &&
            (int.tryParse(json['shortsCount'].toString()) ?? 0) > 0);

    return Channel(
      id: json['id'] ?? json['channelId'] ?? json['_id'] ?? '',
      title: json['title'] ?? json['name'] ?? json['channelTitle'] ?? 'Channel',
      description: json['description'],
      avatarUrl: json['avatarUrl'] ?? json['thumbnail'] ?? json['avatar_url'] ?? json['thumbnailUrl'] ?? '',
      bannerUrl: json['bannerUrl'] ?? json['banner_url'],
      subscriberCount: parsedSubs,
      videoCount: parsedVideos,
      isSubscribed: json['isSubscribed'] ?? json['is_subscribed'] ?? false,
      language: json['language'],
      languages: switch (json['languages']) {
        final List<dynamic> values => List<String>.unmodifiable(values.whereType<String>()),
        _ => null,
      },
      hasShorts: hasShorts,
      isActive: json['isActive'] != false && json['is_active'] != false,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'title': title,
      'description': description,
      'avatarUrl': avatarUrl,
      'bannerUrl': bannerUrl,
      'subscriberCount': subscriberCount,
      'videoCount': videoCount,
      'isSubscribed': isSubscribed,
      'language': language,
      if (languages != null) 'languages': languages,
      'hasShorts': hasShorts,
      'isActive': isActive,
    };
  }
}

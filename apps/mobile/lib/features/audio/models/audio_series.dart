import '../../../shared/ui/language_meta.dart';
import 'audio_track.dart';

/// Represents a collection/series/album/channel of audio tracks.
///
/// Strictly free of speaker/person-credit classification.
class AudioSeries {
  final String id;
  final String title;
  final String description;
  final String? coverUrl;
  final int trackCount;
  final String category;
  final String language;
  final String collectionType;
  final List<String> contentKinds;
  final List<String> languages;
  final List<String> topics;

  /// Newest track publish time for this series, used by "Newest" sort.
  final DateTime? latestPublishedAt;
  final List<AudioTrack> tracks;

  /// Backing YouTube Channel this series belongs to (null for standalone
  /// sermon collections).
  final String? channelId;
  final String? channelName;
  final String? channelThumbnail;

  const AudioSeries({
    required this.id,
    required this.title,
    required this.description,
    this.coverUrl,
    required this.trackCount,
    required this.category,
    this.language = 'en',
    this.collectionType = 'series',
    this.contentKinds = const [],
    this.languages = const [],
    this.topics = const [],
    this.latestPublishedAt,
    this.channelId,
    this.channelName,
    this.channelThumbnail,
    this.tracks = const [],
  });

  /// Effective list of normalized language codes for filtering.
  List<String> get effectiveLanguages =>
      languages.isNotEmpty ? languages : [language];

  static List<String> _parseStringList(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .map((e) => e.toString().trim())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }

  static List<String> _parseLanguages(dynamic rawList, String primary) {
    final result = <String>[];
    if (rawList is List) {
      for (final item in rawList) {
        final code = LanguageMeta.canonicalCode(item.toString());
        if (code.isNotEmpty && !result.contains(code)) {
          result.add(code);
        }
      }
    }
    if (result.isEmpty && primary.isNotEmpty) {
      result.add(primary);
    }
    return List<String>.unmodifiable(result);
  }

  factory AudioSeries.fromJson(Map<String, dynamic> json) {
    final rawTracks = json['tracks'] as List<dynamic>? ?? [];
    final tracks = rawTracks
        .whereType<Map>()
        .map((t) => AudioTrack.fromJson(Map<String, dynamic>.from(t)))
        .toList();

    final normalizedPrimaryLanguage =
        LanguageMeta.canonicalCode((json['language'] ?? 'en').toString());
    final parsedLanguages =
        _parseLanguages(json['languages'], normalizedPrimaryLanguage);

    final rawCollectionType = (json['collectionType'] as String?)?.trim();
    final collectionType =
        (rawCollectionType != null && rawCollectionType.isNotEmpty)
            ? rawCollectionType
            : (json['channelId'] != null ? 'channel' : 'series');

    return AudioSeries(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      coverUrl: json['coverUrl'] as String?,
      trackCount: (json['trackCount'] as num?)?.toInt() ?? tracks.length,
      category: json['category'] as String? ?? 'Teachings',
      language: normalizedPrimaryLanguage,
      collectionType: collectionType,
      contentKinds: _parseStringList(json['contentKinds']),
      languages: parsedLanguages,
      topics: _parseStringList(json['topics']),
      latestPublishedAt: _parseTimestamp(json['latestPublishedAt']),
      channelId: json['channelId'] as String?,
      channelName: json['channelName'] as String?,
      channelThumbnail: json['channelThumbnail'] as String?,
      tracks: tracks,
    );
  }

  /// Accepts an ISO-8601 string (backend/worker) or epoch-millis int (legacy).
  static DateTime? _parseTimestamp(dynamic value) {
    if (value is String) {
      final parsed = DateTime.tryParse(value);
      return parsed?.toUtc();
    }
    if (value is num) {
      return DateTime.fromMillisecondsSinceEpoch(value.toInt(), isUtc: true);
    }
    return null;
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'description': description,
        if (coverUrl != null) 'coverUrl': coverUrl,
        'trackCount': trackCount,
        'category': category,
        'language': language,
        'collectionType': collectionType,
        if (contentKinds.isNotEmpty) 'contentKinds': contentKinds,
        if (languages.isNotEmpty) 'languages': languages,
        if (topics.isNotEmpty) 'topics': topics,
        if (latestPublishedAt != null)
          'latestPublishedAt': latestPublishedAt!.toIso8601String(),
        if (channelId != null) 'channelId': channelId,
        if (channelName != null) 'channelName': channelName,
        if (channelThumbnail != null) 'channelThumbnail': channelThumbnail,
        if (tracks.isNotEmpty)
          'tracks': tracks.map((t) => t.toJson()).toList(),
      };

  AudioSeries copyWith({
    String? id,
    String? title,
    String? description,
    String? coverUrl,
    int? trackCount,
    String? category,
    String? language,
    String? collectionType,
    List<String>? contentKinds,
    List<String>? languages,
    List<String>? topics,
    DateTime? latestPublishedAt,
    bool clearLatestPublishedAt = false,
    String? channelId,
    String? channelName,
    String? channelThumbnail,
    List<AudioTrack>? tracks,
  }) {
    return AudioSeries(
      id: id ?? this.id,
      title: title ?? this.title,
      description: description ?? this.description,
      coverUrl: coverUrl ?? this.coverUrl,
      trackCount: trackCount ?? this.trackCount,
      category: category ?? this.category,
      language: language ?? this.language,
      collectionType: collectionType ?? this.collectionType,
      contentKinds: contentKinds ?? this.contentKinds,
      languages: languages ?? this.languages,
      topics: topics ?? this.topics,
      latestPublishedAt: clearLatestPublishedAt
          ? null
          : (latestPublishedAt ?? this.latestPublishedAt),
      channelId: channelId ?? this.channelId,
      channelName: channelName ?? this.channelName,
      channelThumbnail: channelThumbnail ?? this.channelThumbnail,
      tracks: tracks ?? this.tracks,
    );
  }
}

import 'package:flutter/foundation.dart';
import 'audio_series.dart';
import 'audio_track.dart';

/// Curated editorial collection returned by audio catalog endpoints.
@immutable
class AudioEditorialCollection {
  final String id;
  final String slug;
  final String title;
  final String? subtitle;
  final String description;
  final String? coverUrl;
  final String collectionType;
  final List<String> contentKinds;
  final List<String> languages;
  final List<String> topics;
  final List<String> seriesIds;
  final List<String> trackIds;
  final List<AudioSeries> series;
  final List<AudioTrack> tracks;
  final int itemCount;

  const AudioEditorialCollection({
    required this.id,
    this.slug = '',
    required this.title,
    this.subtitle,
    this.description = '',
    this.coverUrl,
    this.collectionType = 'editorial',
    this.contentKinds = const [],
    this.languages = const [],
    this.topics = const [],
    this.seriesIds = const [],
    this.trackIds = const [],
    this.series = const [],
    this.tracks = const [],
    this.itemCount = 0,
  });

  static List<String> _parseStrings(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .map((e) => e.toString().trim())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }

  factory AudioEditorialCollection.fromJson(Map<String, dynamic> json) {
    final seriesList = (json['series'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => AudioSeries.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);
    final tracksList = (json['tracks'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => AudioTrack.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    final seriesIds = _parseStrings(json['seriesIds']);
    final trackIds = _parseStrings(json['trackIds']);
    final computedCount = seriesList.isNotEmpty || tracksList.isNotEmpty
        ? seriesList.length + tracksList.length
        : seriesIds.length + trackIds.length;

    return AudioEditorialCollection(
      id: json['id'] as String? ?? '',
      slug: json['slug'] as String? ?? (json['id'] as String? ?? ''),
      title: json['title'] as String? ?? '',
      subtitle: json['subtitle'] as String?,
      description: json['description'] as String? ?? '',
      coverUrl: json['coverUrl'] as String?,
      collectionType: json['collectionType'] as String? ?? 'editorial',
      contentKinds: _parseStrings(json['contentKinds']),
      languages: _parseStrings(json['languages']),
      topics: _parseStrings(json['topics']),
      seriesIds: seriesIds,
      trackIds: trackIds,
      series: seriesList,
      tracks: tracksList,
      itemCount: (json['itemCount'] as num?)?.toInt() ?? computedCount,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'slug': slug,
        'title': title,
        if (subtitle != null) 'subtitle': subtitle,
        'description': description,
        if (coverUrl != null) 'coverUrl': coverUrl,
        'collectionType': collectionType,
        if (contentKinds.isNotEmpty) 'contentKinds': contentKinds,
        if (languages.isNotEmpty) 'languages': languages,
        if (topics.isNotEmpty) 'topics': topics,
        if (seriesIds.isNotEmpty) 'seriesIds': seriesIds,
        if (trackIds.isNotEmpty) 'trackIds': trackIds,
        if (series.isNotEmpty)
          'series': series.map((s) => s.toJson()).toList(),
        if (tracks.isNotEmpty)
          'tracks': tracks.map((t) => t.toJson()).toList(),
        'itemCount': itemCount,
      };
}

/// Top-level Audio Catalog payload (always speaker-free).
@immutable
class AudioCatalog {
  final List<AudioSeries> series;
  final List<AudioEditorialCollection> collections;
  final List<AudioSeries> featuredSeries;
  final List<String> availableLanguages;
  final List<String> availableTopics;
  final List<String> availableContentKinds;
  final DateTime? generatedAt;

  const AudioCatalog({
    required this.series,
    this.collections = const [],
    this.featuredSeries = const [],
    this.availableLanguages = const [],
    this.availableTopics = const [],
    this.availableContentKinds = const [],
    this.generatedAt,
  });

  static List<String> _parseStrings(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .map((e) => e.toString().trim())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }

  /// Parses the canonical `{ data: { series, collections, ... } }` envelope.
  factory AudioCatalog.fromEnvelope(Map<String, dynamic> envelope) {
    final rawData = envelope['data'];
    final dataMap = rawData is Map
        ? Map<String, dynamic>.from(rawData)
        : envelope;

    final rawSeries = (dataMap['series'] as List?) ??
        (dataMap['items'] as List?) ??
        const [];
    final seriesList = rawSeries
        .whereType<Map>()
        .map((e) => AudioSeries.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    final collectionsList = (dataMap['collections'] as List? ??
            dataMap['editorialCollections'] as List? ??
            const [])
        .whereType<Map>()
        .map((e) =>
            AudioEditorialCollection.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    final featuredList = (dataMap['featuredSeries'] as List? ??
            dataMap['featured'] as List? ??
            const [])
        .whereType<Map>()
        .map((e) => AudioSeries.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    final generatedAtRaw = dataMap['generatedAt'] ?? envelope['generatedAt'];
    final generatedAt = generatedAtRaw is String
        ? DateTime.tryParse(generatedAtRaw)?.toUtc()
        : (generatedAtRaw is num
            ? DateTime.fromMillisecondsSinceEpoch(generatedAtRaw.toInt(),
                isUtc: true)
            : null);

    return AudioCatalog(
      series: seriesList,
      collections: collectionsList,
      featuredSeries: featuredList,
      availableLanguages: _parseStrings(dataMap['availableLanguages']),
      availableTopics: _parseStrings(dataMap['availableTopics']),
      availableContentKinds: _parseStrings(dataMap['availableContentKinds']),
      generatedAt: generatedAt,
    );
  }

  /// Builds a catalog wrapper from a local/offline series list.
  factory AudioCatalog.fromSeries(List<AudioSeries> seriesList) {
    final languages = <String>{};
    final topics = <String>{};
    final kinds = <String>{};
    for (final s in seriesList) {
      languages.addAll(s.effectiveLanguages);
      topics.addAll(s.topics);
      kinds.addAll(s.contentKinds);
    }
    return AudioCatalog(
      series: List<AudioSeries>.unmodifiable(seriesList),
      availableLanguages: languages.toList(growable: false),
      availableTopics: topics.toList(growable: false),
      availableContentKinds: kinds.toList(growable: false),
    );
  }

  Map<String, dynamic> toJson() => {
        'series': series.map((s) => s.toJson()).toList(),
        if (collections.isNotEmpty)
          'collections': collections.map((c) => c.toJson()).toList(),
        if (featuredSeries.isNotEmpty)
          'featuredSeries': featuredSeries.map((s) => s.toJson()).toList(),
        if (availableLanguages.isNotEmpty)
          'availableLanguages': availableLanguages,
        if (availableTopics.isNotEmpty) 'availableTopics': availableTopics,
        if (availableContentKinds.isNotEmpty)
          'availableContentKinds': availableContentKinds,
        if (generatedAt != null) 'generatedAt': generatedAt!.toIso8601String(),
      };
}

/// Paginated browse response from `GET /api/audio/browse`.
@immutable
class AudioBrowsePage {
  final List<AudioSeries> items;
  final List<AudioTrack> tracks;
  final int total;
  final int page;
  final int limit;
  final bool hasMore;
  final String? nextCursor;

  const AudioBrowsePage({
    required this.items,
    this.tracks = const [],
    required this.total,
    this.page = 1,
    this.limit = 24,
    this.hasMore = false,
    this.nextCursor,
  });

  factory AudioBrowsePage.fromJson(Map<String, dynamic> json) {
    final data =
        json['data'] is Map ? Map<String, dynamic>.from(json['data']) : json;
    final rawItems = (data['items'] as List?) ??
        (data['series'] as List?) ??
        const [];
    final items = rawItems
        .whereType<Map>()
        .map((e) => AudioSeries.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);
    final tracks = (data['tracks'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => AudioTrack.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    final total = (data['total'] as num?)?.toInt() ?? items.length;
    final page = (data['page'] as num?)?.toInt() ?? 1;
    final limit = (data['limit'] as num?)?.toInt() ?? 24;
    final nextCursor = data['nextCursor'] as String?;
    final hasMore = data['hasMore'] is bool
        ? data['hasMore'] as bool
        : (nextCursor != null && nextCursor.isNotEmpty) ||
            (page * limit < total);

    return AudioBrowsePage(
      items: items,
      tracks: tracks,
      total: total,
      page: page,
      limit: limit,
      hasMore: hasMore,
      nextCursor: nextCursor,
    );
  }

  Map<String, dynamic> toJson() => {
        'items': items.map((s) => s.toJson()).toList(),
        if (tracks.isNotEmpty) 'tracks': tracks.map((t) => t.toJson()).toList(),
        'total': total,
        'page': page,
        'limit': limit,
        'hasMore': hasMore,
        if (nextCursor != null) 'nextCursor': nextCursor,
      };
}

/// Structured search result from `GET /api/audio/search`.
@immutable
class AudioSearchResult {
  final String query;
  final List<AudioSeries> series;
  final List<AudioTrack> tracks;
  final List<AudioEditorialCollection> collections;
  final int totalSeries;
  final int totalTracks;

  const AudioSearchResult({
    required this.query,
    this.series = const [],
    this.tracks = const [],
    this.collections = const [],
    int? totalSeries,
    int? totalTracks,
  })  : totalSeries = totalSeries ?? series.length,
        totalTracks = totalTracks ?? tracks.length;

  bool get isEmpty => series.isEmpty && tracks.isEmpty && collections.isEmpty;

  factory AudioSearchResult.fromEnvelope(
    String query,
    Map<String, dynamic> envelope,
  ) {
    final rawData = envelope['data'];
    final data =
        rawData is Map ? Map<String, dynamic>.from(rawData) : envelope;
    final seriesList = (data['series'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => AudioSeries.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);
    final tracksList = (data['tracks'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => AudioTrack.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);
    final collectionsList = (data['collections'] as List? ?? const [])
        .whereType<Map>()
        .map((e) =>
            AudioEditorialCollection.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);

    return AudioSearchResult(
      query: query,
      series: seriesList,
      tracks: tracksList,
      collections: collectionsList,
      totalSeries: (data['totalSeries'] as num?)?.toInt() ?? seriesList.length,
      totalTracks: (data['totalTracks'] as num?)?.toInt() ?? tracksList.length,
    );
  }

  Map<String, dynamic> toJson() => {
        'query': query,
        'series': series.map((s) => s.toJson()).toList(),
        'tracks': tracks.map((t) => t.toJson()).toList(),
        if (collections.isNotEmpty)
          'collections': collections.map((c) => c.toJson()).toList(),
        'totalSeries': totalSeries,
        'totalTracks': totalTracks,
      };
}

/// Resolved playback stream metadata from `GET /api/audio/stream/:id`.
@immutable
class AudioStreamResolution {
  final String trackId;
  final String streamUrl;
  final String? fallbackUrl;
  final DateTime? expiresAt;
  final String? mimeType;
  final bool seekable;
  final bool downloadAllowed;
  final int? durationSeconds;

  const AudioStreamResolution({
    required this.trackId,
    required this.streamUrl,
    this.fallbackUrl,
    this.expiresAt,
    this.mimeType,
    this.seekable = true,
    this.downloadAllowed = true,
    this.durationSeconds,
  });

  bool get isExpired =>
      expiresAt != null && DateTime.now().toUtc().isAfter(expiresAt!);

  factory AudioStreamResolution.fromJson(
    String trackId,
    Map<String, dynamic> json,
  ) {
    final data =
        json['data'] is Map ? Map<String, dynamic>.from(json['data']) : json;
    final rawExpires = data['expiresAt'];
    final expiresAt = rawExpires is String
        ? DateTime.tryParse(rawExpires)?.toUtc()
        : (rawExpires is num
            ? DateTime.fromMillisecondsSinceEpoch(rawExpires.toInt(),
                isUtc: true)
            : null);

    return AudioStreamResolution(
      trackId: (data['trackId'] as String?) ?? trackId,
      streamUrl: (data['streamUrl'] ?? data['url'] ?? '').toString(),
      fallbackUrl: data['fallbackUrl'] as String?,
      expiresAt: expiresAt,
      mimeType: data['mimeType'] as String?,
      seekable: data['seekable'] is bool ? data['seekable'] as bool : true,
      downloadAllowed: data['downloadAllowed'] is bool
          ? data['downloadAllowed'] as bool
          : true,
      durationSeconds: (data['durationSeconds'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
        'trackId': trackId,
        'streamUrl': streamUrl,
        if (fallbackUrl != null) 'fallbackUrl': fallbackUrl,
        if (expiresAt != null) 'expiresAt': expiresAt!.toIso8601String(),
        if (mimeType != null) 'mimeType': mimeType,
        'seekable': seekable,
        'downloadAllowed': downloadAllowed,
        if (durationSeconds != null) 'durationSeconds': durationSeconds,
      };
}

/// Filter draft for audio browse and search surfaces.
///
/// Contains zero speaker/person-credit filter fields.
@immutable
class AudioFilterDraft {
  final String? contentKind;
  final String? teachingSubtype;
  final String? collectionType;
  final Set<String> languages;
  final Set<String> topics;
  final String? scriptureBook;
  final String? channelId;
  final String sortBy;
  final bool downloadedOnly;

  const AudioFilterDraft({
    this.contentKind,
    this.teachingSubtype,
    this.collectionType,
    this.languages = const {},
    this.topics = const {},
    this.scriptureBook,
    this.channelId,
    this.sortBy = 'featured',
    this.downloadedOnly = false,
  });

  bool get isEmpty =>
      contentKind == null &&
      teachingSubtype == null &&
      collectionType == null &&
      languages.isEmpty &&
      topics.isEmpty &&
      scriptureBook == null &&
      channelId == null &&
      !downloadedOnly;

  int get activeFilterCount {
    var count = 0;
    if (contentKind != null && contentKind!.isNotEmpty) count++;
    if (teachingSubtype != null && teachingSubtype!.isNotEmpty) count++;
    if (collectionType != null && collectionType!.isNotEmpty) count++;
    if (languages.isNotEmpty) count++;
    if (topics.isNotEmpty) count++;
    if (scriptureBook != null && scriptureBook!.isNotEmpty) count++;
    if (channelId != null && channelId!.isNotEmpty) count++;
    if (downloadedOnly) count++;
    return count;
  }

  Map<String, String> toQueryParameters() {
    final params = <String, String>{};
    if (contentKind != null && contentKind!.trim().isNotEmpty) {
      params['contentKind'] = contentKind!.trim();
    }
    if (teachingSubtype != null && teachingSubtype!.trim().isNotEmpty) {
      params['teachingSubtype'] = teachingSubtype!.trim();
    }
    if (collectionType != null && collectionType!.trim().isNotEmpty) {
      params['collectionType'] = collectionType!.trim();
    }
    if (languages.isNotEmpty) {
      final sorted = languages.toList()..sort();
      params['languages'] = sorted.join(',');
    }
    if (topics.isNotEmpty) {
      final sorted = topics.toList()..sort();
      params['topics'] = sorted.join(',');
    }
    if (scriptureBook != null && scriptureBook!.trim().isNotEmpty) {
      params['scriptureBook'] = scriptureBook!.trim();
    }
    if (channelId != null && channelId!.trim().isNotEmpty) {
      params['channelId'] = channelId!.trim();
    }
    if (sortBy.trim().isNotEmpty) {
      params['sort'] = sortBy.trim();
    }
    return params;
  }

  AudioFilterDraft copyWith({
    String? contentKind,
    bool clearContentKind = false,
    String? teachingSubtype,
    bool clearTeachingSubtype = false,
    String? collectionType,
    bool clearCollectionType = false,
    Set<String>? languages,
    Set<String>? topics,
    String? scriptureBook,
    bool clearScriptureBook = false,
    String? channelId,
    bool clearChannelId = false,
    String? sortBy,
    bool? downloadedOnly,
  }) {
    return AudioFilterDraft(
      contentKind:
          clearContentKind ? null : (contentKind ?? this.contentKind),
      teachingSubtype: clearTeachingSubtype
          ? null
          : (teachingSubtype ?? this.teachingSubtype),
      collectionType: clearCollectionType
          ? null
          : (collectionType ?? this.collectionType),
      languages: languages ?? this.languages,
      topics: topics ?? this.topics,
      scriptureBook:
          clearScriptureBook ? null : (scriptureBook ?? this.scriptureBook),
      channelId: clearChannelId ? null : (channelId ?? this.channelId),
      sortBy: sortBy ?? this.sortBy,
      downloadedOnly: downloadedOnly ?? this.downloadedOnly,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AudioFilterDraft &&
          runtimeType == other.runtimeType &&
          contentKind == other.contentKind &&
          teachingSubtype == other.teachingSubtype &&
          collectionType == other.collectionType &&
          setEquals(languages, other.languages) &&
          setEquals(topics, other.topics) &&
          scriptureBook == other.scriptureBook &&
          channelId == other.channelId &&
          sortBy == other.sortBy &&
          downloadedOnly == other.downloadedOnly;

  @override
  int get hashCode => Object.hash(
        contentKind,
        teachingSubtype,
        collectionType,
        Object.hashAllUnordered(languages),
        Object.hashAllUnordered(topics),
        scriptureBook,
        channelId,
        sortBy,
        downloadedOnly,
      );
}

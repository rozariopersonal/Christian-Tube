import 'package:mobile/core/config/app_config.dart';
import '../../../shared/ui/language_meta.dart';
import 'audio_scripture_ref.dart';

/// Represents a single audio track (teaching, sermon, song, or Bible reading).
///
/// Strictly free of speaker/person-credit classification.
class AudioTrack {
  final String id;
  final String title;
  final String seriesId;
  final String seriesTitle;
  final int? sequence;
  final String? contentKind;
  final String? teachingSubtype;
  final List<String> languages;
  final List<String> topics;
  final List<AudioScriptureRef> scriptureReferences;
  final bool downloadAllowed;
  final bool seekable;
  final int? alignmentOffsetSeconds;
  final String? channelName;
  final String? youtubeVideoId;
  final List<String>? tags;
  final String? thumbnailUrl;
  final String? publishedAt;
  final int durationSeconds;
  final String audioUrl;
  final String? streamUrl;
  final String? fallbackUrl;
  final String? coverUrl;
  final String? language;
  final String? secondaryLanguage;
  final String? scriptureBook;
  final int? scriptureChapter;
  final int? scriptureVerse;

  const AudioTrack({
    required this.id,
    required this.title,
    required this.seriesId,
    required this.seriesTitle,
    this.sequence,
    this.contentKind,
    this.teachingSubtype,
    this.languages = const [],
    this.topics = const [],
    this.scriptureReferences = const [],
    this.downloadAllowed = true,
    this.seekable = true,
    this.alignmentOffsetSeconds,
    this.channelName,
    this.youtubeVideoId,
    this.tags,
    this.thumbnailUrl,
    this.publishedAt,
    required this.durationSeconds,
    required this.audioUrl,
    this.streamUrl,
    this.fallbackUrl,
    this.coverUrl,
    this.language,
    this.secondaryLanguage,
    this.scriptureBook,
    this.scriptureChapter,
    this.scriptureVerse,
  });

  String get formattedDuration {
    final hours = durationSeconds ~/ 3600;
    final minutes = (durationSeconds % 3600) ~/ 60;
    final seconds = durationSeconds % 60;
    if (hours > 0) {
      return '$hours:${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
    }
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }

  /// Preferred image URL for this track: prefers [thumbnailUrl], then [coverUrl].
  String? get displayImageUrl {
    if (thumbnailUrl != null && thumbnailUrl!.isNotEmpty) {
      return thumbnailUrl;
    }
    if (coverUrl != null && coverUrl!.isNotEmpty) {
      return coverUrl;
    }
    return null;
  }

  bool get hasScripture =>
      scriptureReferences.isNotEmpty ||
      (scriptureBook != null &&
          scriptureChapter != null &&
          scriptureChapter! > 0);

  String get scriptureRefText {
    if (scriptureReferences.isNotEmpty) {
      return scriptureReferences.first.displayText;
    }
    if (scriptureBook == null ||
        scriptureChapter == null ||
        scriptureChapter! <= 0) {
      return '';
    }
    if (scriptureVerse != null && scriptureVerse! > 0) {
      return '$scriptureBook $scriptureChapter:$scriptureVerse';
    }
    return '$scriptureBook $scriptureChapter';
  }

  static List<String> _parseStringList(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .map((e) => e.toString().trim())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }

  static List<String> _parseLanguages(
    dynamic rawList,
    String? primary,
    String? secondary,
  ) {
    final result = <String>[];
    void addCode(String? value) {
      if (value == null || value.trim().isEmpty) return;
      final canonical = LanguageMeta.canonicalCode(value);
      if (canonical.isNotEmpty && !result.contains(canonical)) {
        result.add(canonical);
      }
    }

    if (rawList is List) {
      for (final item in rawList) {
        addCode(item?.toString());
      }
    }
    if (result.isEmpty) {
      addCode(primary);
      addCode(secondary);
    }
    return List<String>.unmodifiable(result);
  }

  static List<AudioScriptureRef> _parseScriptureRefs(
    dynamic raw,
    String? book,
    int? chapter,
    int? verse,
  ) {
    if (raw is List && raw.isNotEmpty) {
      final parsed = <AudioScriptureRef>[];
      for (final entry in raw) {
        if (entry is Map) {
          final ref = AudioScriptureRef.fromJson(
            Map<String, dynamic>.from(entry),
          );
          if (ref.book.isNotEmpty && ref.chapter > 0) {
            parsed.add(ref);
          }
        }
      }
      if (parsed.isNotEmpty) return List<AudioScriptureRef>.unmodifiable(parsed);
    }
    if (book != null && book.isNotEmpty && chapter != null && chapter > 0) {
      return List<AudioScriptureRef>.unmodifiable([
        AudioScriptureRef(
          book: book,
          chapter: chapter,
          verseStart: (verse != null && verse > 0) ? verse : null,
        ),
      ]);
    }
    return const [];
  }

  factory AudioTrack.fromJson(Map<String, dynamic> json) {
    final parsedAudioUrl = json['audioUrl'] as String? ?? '';
    String? resolvedStreamUrl = json['streamUrl'] as String?;

    // Override static expiring S3 stream URLs with backend resolver for Audio.com tracks
    if (parsedAudioUrl.contains('audio.com/')) {
      final audioId = parsedAudioUrl
          .split('audio.com/')
          .last
          .split('?')
          .first
          .replaceAll(RegExp(r'[^0-9]'), '');
      if (audioId.isNotEmpty) {
        resolvedStreamUrl = '${AppConfig.apiBaseUrl}/api/audio/stream/$audioId';
      }
    }

    final primaryLang = json['language'] as String?;
    final secondaryLang = json['secondaryLanguage'] as String?;
    final parsedLanguages =
        _parseLanguages(json['languages'], primaryLang, secondaryLang);

    final scriptureBook = json['scriptureBook'] as String?;
    final scriptureChapter = (json['scriptureChapter'] as num?)?.toInt();
    final scriptureVerse = (json['scriptureVerse'] as num?)?.toInt();
    final scriptureRefs = _parseScriptureRefs(
      json['scriptureReferences'],
      scriptureBook,
      scriptureChapter,
      scriptureVerse,
    );

    final primaryRef = scriptureRefs.isNotEmpty ? scriptureRefs.first : null;

    return AudioTrack(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      seriesId: json['seriesId'] as String? ?? '',
      seriesTitle: json['seriesTitle'] as String? ?? '',
      sequence: (json['sequence'] as num?)?.toInt(),
      contentKind: json['contentKind'] as String?,
      teachingSubtype: json['teachingSubtype'] as String?,
      languages: parsedLanguages,
      topics: _parseStringList(json['topics']),
      scriptureReferences: scriptureRefs,
      downloadAllowed: json['downloadAllowed'] is bool
          ? json['downloadAllowed'] as bool
          : true,
      seekable: json['seekable'] is bool ? json['seekable'] as bool : true,
      alignmentOffsetSeconds: (json['alignmentOffsetSeconds'] as num?)?.toInt(),
      channelName: json['channelName'] as String?,
      youtubeVideoId: json['youtubeVideoId'] as String?,
      tags: (json['tags'] as List?)?.map((e) => e.toString()).toList(),
      thumbnailUrl: json['thumbnailUrl'] as String?,
      publishedAt: json['publishedAt']?.toString(),
      durationSeconds: (json['durationSeconds'] as num?)?.toInt() ?? 0,
      audioUrl: parsedAudioUrl,
      streamUrl: resolvedStreamUrl,
      fallbackUrl: json['fallbackUrl'] as String?,
      coverUrl: json['coverUrl'] as String?,
      language: primaryLang ??
          (parsedLanguages.isNotEmpty ? parsedLanguages.first : null),
      secondaryLanguage: secondaryLang ??
          (parsedLanguages.length > 1 ? parsedLanguages[1] : null),
      scriptureBook: scriptureBook ?? primaryRef?.book,
      scriptureChapter: scriptureChapter ?? primaryRef?.chapter,
      scriptureVerse: scriptureVerse ?? primaryRef?.verseStart,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'seriesId': seriesId,
        'seriesTitle': seriesTitle,
        if (sequence != null) 'sequence': sequence,
        if (contentKind != null) 'contentKind': contentKind,
        if (teachingSubtype != null) 'teachingSubtype': teachingSubtype,
        if (languages.isNotEmpty) 'languages': languages,
        if (topics.isNotEmpty) 'topics': topics,
        if (scriptureReferences.isNotEmpty)
          'scriptureReferences':
              scriptureReferences.map((r) => r.toJson()).toList(),
        'downloadAllowed': downloadAllowed,
        'seekable': seekable,
        if (alignmentOffsetSeconds != null)
          'alignmentOffsetSeconds': alignmentOffsetSeconds,
        if (channelName != null) 'channelName': channelName,
        if (youtubeVideoId != null) 'youtubeVideoId': youtubeVideoId,
        if (tags != null) 'tags': tags,
        if (thumbnailUrl != null) 'thumbnailUrl': thumbnailUrl,
        if (publishedAt != null) 'publishedAt': publishedAt,
        'durationSeconds': durationSeconds,
        'audioUrl': audioUrl,
        if (streamUrl != null) 'streamUrl': streamUrl,
        if (fallbackUrl != null) 'fallbackUrl': fallbackUrl,
        if (coverUrl != null) 'coverUrl': coverUrl,
        if (language != null) 'language': language,
        if (secondaryLanguage != null) 'secondaryLanguage': secondaryLanguage,
        if (scriptureBook != null) 'scriptureBook': scriptureBook,
        if (scriptureChapter != null) 'scriptureChapter': scriptureChapter,
        if (scriptureVerse != null) 'scriptureVerse': scriptureVerse,
      };

  AudioTrack copyWith({
    String? id,
    String? title,
    String? seriesId,
    String? seriesTitle,
    int? sequence,
    String? contentKind,
    String? teachingSubtype,
    List<String>? languages,
    List<String>? topics,
    List<AudioScriptureRef>? scriptureReferences,
    bool? downloadAllowed,
    bool? seekable,
    int? alignmentOffsetSeconds,
    String? channelName,
    String? youtubeVideoId,
    List<String>? tags,
    String? thumbnailUrl,
    String? publishedAt,
    int? durationSeconds,
    String? audioUrl,
    String? streamUrl,
    String? fallbackUrl,
    String? coverUrl,
    String? language,
    String? secondaryLanguage,
    String? scriptureBook,
    int? scriptureChapter,
    int? scriptureVerse,
  }) {
    return AudioTrack(
      id: id ?? this.id,
      title: title ?? this.title,
      seriesId: seriesId ?? this.seriesId,
      seriesTitle: seriesTitle ?? this.seriesTitle,
      sequence: sequence ?? this.sequence,
      contentKind: contentKind ?? this.contentKind,
      teachingSubtype: teachingSubtype ?? this.teachingSubtype,
      languages: languages ?? this.languages,
      topics: topics ?? this.topics,
      scriptureReferences: scriptureReferences ?? this.scriptureReferences,
      downloadAllowed: downloadAllowed ?? this.downloadAllowed,
      seekable: seekable ?? this.seekable,
      alignmentOffsetSeconds:
          alignmentOffsetSeconds ?? this.alignmentOffsetSeconds,
      channelName: channelName ?? this.channelName,
      youtubeVideoId: youtubeVideoId ?? this.youtubeVideoId,
      tags: tags ?? this.tags,
      thumbnailUrl: thumbnailUrl ?? this.thumbnailUrl,
      publishedAt: publishedAt ?? this.publishedAt,
      durationSeconds: durationSeconds ?? this.durationSeconds,
      audioUrl: audioUrl ?? this.audioUrl,
      streamUrl: streamUrl ?? this.streamUrl,
      fallbackUrl: fallbackUrl ?? this.fallbackUrl,
      coverUrl: coverUrl ?? this.coverUrl,
      language: language ?? this.language,
      secondaryLanguage: secondaryLanguage ?? this.secondaryLanguage,
      scriptureBook: scriptureBook ?? this.scriptureBook,
      scriptureChapter: scriptureChapter ?? this.scriptureChapter,
      scriptureVerse: scriptureVerse ?? this.scriptureVerse,
    );
  }
}

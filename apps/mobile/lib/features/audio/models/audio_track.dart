import 'package:mobile/core/config/app_config.dart';

/// Represents a single audio sermon or teaching track.
class AudioTrack {
  final String id;
  final String title;
  final String seriesId;
  final String seriesTitle;
  final String speaker;
  final String? channelName; // YouTube channel name
  final String? youtubeVideoId; // YouTube video ID for linking
  final List<String>? tags; // YouTube video tags
  final String? thumbnailUrl; // Thumbnail URL for the audio
  final String? publishedAt; // Publication date ISO string
  final int durationSeconds;
  final String audioUrl;
  final String? streamUrl; // Resolved direct audio stream URL (for audio.com etc.)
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
    required this.speaker,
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
      scriptureBook != null && scriptureChapter != null && scriptureChapter! > 0;

  String get scriptureRefText {
    if (!hasScripture) return '';
    if (scriptureVerse != null && scriptureVerse! > 0) {
      return '$scriptureBook $scriptureChapter:$scriptureVerse';
    }
    return '$scriptureBook $scriptureChapter';
  }

  /// Resolves the backend stream proxy URL for `audio.com/` landing-page URLs.
  ///
  /// Returns `null` when [audioUrl] is not an `audio.com/` URL or contains no
  /// numeric track ID.
  static String? resolveAudioComStreamUrl(String audioUrl) {
    if (!audioUrl.contains('audio.com/')) return null;
    final audioId = audioUrl
        .split('audio.com/')
        .last
        .split('?')
        .first
        .replaceAll(RegExp(r'[^0-9]'), '');
    if (audioId.isEmpty) return null;
    final base = AppConfig.apiBaseUrl.replaceFirst(RegExp(r'/+$'), '');
    return '$base/audio/stream/$audioId';
  }

  /// Playable stream URL for this track.
  ///
  /// Always routes `audio.com/` tracks through the backend stream resolver so
  /// tracks loaded from SQLite, sync, or stale caches never hit an HTML player
  /// page or an expired presigned S3 URL.
  String get effectiveStreamUrl {
    final resolved = resolveAudioComStreamUrl(audioUrl);
    if (resolved != null && resolved.isNotEmpty) return resolved;
    if (streamUrl != null && streamUrl!.isNotEmpty) return streamUrl!;
    return audioUrl;
  }

  factory AudioTrack.fromJson(Map<String, dynamic> json) {
    final parsedAudioUrl = json['audioUrl'] as String? ?? '';
    final resolvedStreamUrl =
        resolveAudioComStreamUrl(parsedAudioUrl) ?? json['streamUrl'] as String?;

    return AudioTrack(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      seriesId: json['seriesId'] as String? ?? '',
      seriesTitle: json['seriesTitle'] as String? ?? '',
      speaker: json['speaker'] as String? ?? json['channelName'] as String? ?? '',
      channelName: json['channelName'] as String?,
      youtubeVideoId: json['youtubeVideoId'] as String?,
      tags: (json['tags'] as List?)?.cast<String>(),
      thumbnailUrl: json['thumbnailUrl'] as String?,
      publishedAt: json['publishedAt'] as String?,
      durationSeconds: json['durationSeconds'] as int? ?? 0,
      audioUrl: parsedAudioUrl,
      streamUrl: resolvedStreamUrl,
      fallbackUrl: json['fallbackUrl'] as String?,
      coverUrl: json['coverUrl'] as String?,
      language: json['language'] as String?,
      secondaryLanguage: json['secondaryLanguage'] as String?,
      scriptureBook: json['scriptureBook'] as String?,
      scriptureChapter: json['scriptureChapter'] as int?,
      scriptureVerse: json['scriptureVerse'] as int?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'seriesId': seriesId,
        'seriesTitle': seriesTitle,
        'speaker': speaker,
        'channelName': channelName,
        'youtubeVideoId': youtubeVideoId,
        if (tags != null) 'tags': tags,
        'thumbnailUrl': thumbnailUrl,
        'publishedAt': publishedAt,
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
}

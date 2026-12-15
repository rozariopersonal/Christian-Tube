/// Kind of YouTube target extracted from a shared text/URL.
enum ShareTargetKind { video, shortVideo, channel }

/// Parsed YouTube share payload ready for popup preview & resolution.
class ParsedShareTarget {
  final ShareTargetKind kind;
  final String normalizedUrl;
  final String? videoId;

  const ParsedShareTarget({
    required this.kind,
    required this.normalizedUrl,
    this.videoId,
  });

  bool get isChannel => kind == ShareTargetKind.channel;
  bool get isShort => kind == ShareTargetKind.shortVideo;
  String get defaultMediaKind => isShort ? 'SHORT' : 'VIDEO';
}

/// Extracts and classifies YouTube video, Short, and channel URLs from
/// Android `ACTION_SEND` text payloads (e.g. `"Title https://youtu.be/..."`).
class ShareIntentParser {
  static final RegExp _urlRegex = RegExp(
    r'https?://[^\s<>"]+',
    caseSensitive: false,
  );
  static final RegExp _videoIdRegex = RegExp(r'^[A-Za-z0-9_-]{11}$');

  static ParsedShareTarget? parse(String? rawText) {
    final trimmed = rawText?.trim() ?? '';
    if (trimmed.isEmpty) return null;

    if (trimmed.startsWith('@') && trimmed.length >= 2 && !trimmed.contains(' ')) {
      return ParsedShareTarget(
        kind: ShareTargetKind.channel,
        normalizedUrl: 'https://www.youtube.com/$trimmed',
      );
    }

    final matches = _urlRegex.allMatches(trimmed);
    for (final match in matches) {
      final cleaned = _stripTrailingPunctuation(match.group(0)!);
      final uri = Uri.tryParse(cleaned);
      if (uri == null) continue;
      final parsed = _classifyUri(uri);
      if (parsed != null) return parsed;
    }
    return null;
  }

  static String _stripTrailingPunctuation(String raw) {
    return raw.replaceFirst(RegExp(r'[),.;!?]+$'), '');
  }

  static ParsedShareTarget? _classifyUri(Uri uri) {
    final host = uri.host.toLowerCase();
    final isYoutubeHost =
        host == 'youtu.be' ||
        host == 'youtube.com' ||
        host.endsWith('.youtube.com');
    if (!isYoutubeHost) return null;

    final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();

    // youtu.be/<id>
    if (host == 'youtu.be' && segments.isNotEmpty) {
      final id = segments.first;
      if (_videoIdRegex.hasMatch(id)) {
        return ParsedShareTarget(
          kind: ShareTargetKind.video,
          normalizedUrl: 'https://www.youtube.com/watch?v=$id',
          videoId: id,
        );
      }
    }

    // youtube.com/watch?v=<id>
    final vParam = uri.queryParameters['v'];
    if (vParam != null && _videoIdRegex.hasMatch(vParam)) {
      return ParsedShareTarget(
        kind: ShareTargetKind.video,
        normalizedUrl: 'https://www.youtube.com/watch?v=$vParam',
        videoId: vParam,
      );
    }

    if (segments.isNotEmpty) {
      final first = segments.first.toLowerCase();

      // /shorts/<id>
      if (first == 'shorts' &&
          segments.length >= 2 &&
          _videoIdRegex.hasMatch(segments[1])) {
        final id = segments[1];
        return ParsedShareTarget(
          kind: ShareTargetKind.shortVideo,
          normalizedUrl: 'https://www.youtube.com/shorts/$id',
          videoId: id,
        );
      }

      // /live/<id> or /embed/<id>
      if ((first == 'live' || first == 'embed') &&
          segments.length >= 2 &&
          _videoIdRegex.hasMatch(segments[1])) {
        final id = segments[1];
        return ParsedShareTarget(
          kind: ShareTargetKind.video,
          normalizedUrl: 'https://www.youtube.com/watch?v=$id',
          videoId: id,
        );
      }

      // /@handle, /channel/UC..., /c/..., /user/...
      if (segments.first.startsWith('@') ||
          first == 'channel' ||
          first == 'c' ||
          first == 'user') {
        final cleanUri = Uri(
          scheme: 'https',
          host: 'www.youtube.com',
          pathSegments: segments,
        );
        return ParsedShareTarget(
          kind: ShareTargetKind.channel,
          normalizedUrl: cleanUri.toString(),
        );
      }
    }

    return null;
  }
}

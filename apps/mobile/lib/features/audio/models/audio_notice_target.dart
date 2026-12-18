import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../../core/api/release_assets.dart';
import 'audio_track.dart';

/// A versioned audio notice names a catalog item, never a server-supplied route.
class AudioNoticeTarget {
  const AudioNoticeTarget._(this.seriesId, this.trackId, this.revision);

  final String seriesId;
  final String trackId;
  final String revision;

  Uri get seriesUri => Uri(pathSegments: ['', 'audio', 'series', seriesId]);

  static AudioNoticeTarget? parse(Map<String, dynamic> data) {
    String? checked(String key, RegExp pattern) {
      final value = data[key];
      return value is String && pattern.hasMatch(value) ? value : null;
    }

    final id = RegExp(r'^[a-z0-9_-]{1,249}$');
    final series = checked('seriesId', id);
    final track = checked('trackId', id);
    final revision = checked('revision', RegExp(r'^[a-f0-9]{40}$'));
    if (series == null || track == null || revision == null) return null;
    return AudioNoticeTarget._(series, track, revision);
  }

  Future<AudioTrack?> loadTrack({http.Client? client}) async {
    final transport = client ?? http.Client();
    try {
      for (final url in ReleaseAssets.urlsFor(
        'audio/series/$seriesId.json',
        releaseCommit: revision,
      )) {
        try {
          final response = await transport
              .get(Uri.parse(url))
              .timeout(const Duration(seconds: 5));
          if (response.statusCode != 200) continue;
          final series = jsonDecode(response.body) as Map<String, dynamic>;
          if (series['id'] != seriesId || series['tracks'] is! List) continue;
          final tracks = (series['tracks'] as List)
              .whereType<Map<String, dynamic>>()
              .where(
                (row) => row['id'] == trackId && row['seriesId'] == seriesId,
              )
              .toList();
          if (tracks.length != 1) continue;
          final track = AudioTrack.fromJson({
            ...tracks.single,
            'streamUrl': null,
            'fallbackUrl': null,
          });
          final media = Uri.tryParse(track.audioUrl);
          if (media == null ||
              media.scheme != 'https' ||
              media.userInfo.isNotEmpty ||
              media.hasPort ||
              !RegExp(r'^(?:www\.|tamil\.|cdn\.)?cfcindia\.(?:com|org)$')
                  .hasMatch(media.host) ||
              !media.path.toLowerCase().endsWith('.mp3')) {
            continue;
          }
          return track;
        } catch (_) {
          // Fall back to the other immutable asset origin, then the catalog.
        }
      }
      return null;
    } finally {
      if (client == null) transport.close();
    }
  }
}

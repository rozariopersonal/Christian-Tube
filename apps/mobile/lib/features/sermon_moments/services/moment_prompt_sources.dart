import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import 'moment_ranker.dart';

typedef MomentPromptSource = ({String videoId, int startSeconds});
typedef MomentPromptSourceLookup = Future<List<MomentPromptSource>> Function(
  List<RankedMoment> moments,
);

final _youtubeId = RegExp(r'^[A-Za-z0-9_-]{11}$');

/// Looks up one bounded batch in the ranker's original order. All qualifying
/// search results compete for the prompt budget only after caption filtering.
Future<List<MomentPromptSource>> fetchCaptionedMomentSources(
  List<RankedMoment> moments, {
  Dio? dio,
}) async {
  final candidates = <String>{};
  for (final ranked in moments) {
    final id = ranked.moment.videoId;
    if (_youtubeId.hasMatch(id)) candidates.add(id);
    if (candidates.length == 50) break;
  }
  if (candidates.isEmpty) return const [];

  final client = dio ?? ApiClient().dio;
  final cancel = CancelToken();
  try {
    final response = await client.post<Map<String, dynamic>>(
      '/api/videos/caption-status',
      data: {'videoIds': candidates.toList()},
      cancelToken: cancel,
    ).timeout(const Duration(seconds: 8), onTimeout: () {
      cancel.cancel('Caption status lookup timed out');
      throw StateError('Caption status lookup timed out');
    });
    final statuses = response.data?['captionsById'];
    if (statuses is! Map) throw const FormatException('Invalid caption status');
    return [
      for (final ranked in moments)
        if (candidates.contains(ranked.moment.videoId) &&
            statuses[ranked.moment.videoId] == true)
          (
            videoId: ranked.moment.videoId,
            startSeconds: ranked.moment.startSeconds,
          ),
    ];
  } finally {
    if (dio == null) client.close(force: true);
  }
}

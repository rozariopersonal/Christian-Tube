import 'moment_ranker.dart';

typedef MomentPromptSource = ({String videoId, int startSeconds});

final _youtubeId = RegExp(r'^[A-Za-z0-9_-]{11}$');

/// Build timestamped links from the already-ranked moments without a lookup.
List<MomentPromptSource> momentPromptSources(List<RankedMoment> moments) => [
  for (final ranked in moments)
    if (_youtubeId.hasMatch(ranked.moment.videoId))
      (
        videoId: ranked.moment.videoId,
        startSeconds: ranked.moment.startSeconds,
      ),
];

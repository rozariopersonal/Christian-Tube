import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';

enum MomentTier { best, strong, related }

class RankedMoment {
  final SermonMoment moment;
  final int rank;
  final MomentTier tier;
  final double relevance;
  const RankedMoment({
    required this.moment,
    required this.rank,
    required this.tier,
    required this.relevance,
  });
}

class MomentSummary {
  final int momentCount;
  final int videoCount;
  const MomentSummary(this.momentCount, this.videoCount);
}

/// Ranks, de-duplicates and tiers raw semantic-search moments.
class MomentRanker {
  /// Default minimum score. Upstash HYBRID (RRF) returns scores around
  /// `0.01..0.033`, so a hardcoded 0.3 floor would drop every hit. Instead we
  /// only require a positive score by default and use [relativeCutoff] against
  /// the top hit to trim weak tail results.
  static const double defaultMinScore = 0.0;
  static const double defaultRelativeCutoff = 0.4;
  static const int maxPerVideo = 3;
  static const int mergeGapSeconds = 15;

  final double minScore;
  final double relativeCutoff;
  const MomentRanker({
    this.minScore = defaultMinScore,
    this.relativeCutoff = defaultRelativeCutoff,
  });

  List<RankedMoment> rank(List<SermonMoment> input) {
    final sorted = input
        .where((m) => m.score > 0 && m.score >= minScore)
        .toList()
      ..sort((a, b) => b.score.compareTo(a.score));
    if (sorted.isEmpty) return const [];
    final topRaw = sorted.first.score;
    final relFloor = topRaw * relativeCutoff;
    final filtered = sorted.where((m) => m.score >= relFloor);
    final kept = <SermonMoment>[];
    final perVideo = <String, int>{};
    for (final m in filtered) {
      final overlaps = kept.any((k) =>
          k.videoId == m.videoId &&
          m.startSeconds <= k.endSeconds + mergeGapSeconds &&
          k.startSeconds <= m.endSeconds + mergeGapSeconds);
      if (overlaps) continue;
      final n = perVideo[m.videoId] ?? 0;
      if (n >= maxPerVideo) continue;
      perVideo[m.videoId] = n + 1;
      kept.add(m);
    }
    if (kept.isEmpty) return const [];
    final top = kept.first.score;
    return [
      for (var i = 0; i < kept.length; i++)
        () {
          final rel = top <= 0 ? 0.0 : (kept[i].score / top).clamp(0.0, 1.0);
          final tier = (i == 0 || rel >= 0.92)
              ? MomentTier.best
              : rel >= 0.75
                  ? MomentTier.strong
                  : MomentTier.related;
          return RankedMoment(
              moment: kept[i], rank: i + 1, tier: tier, relevance: rel);
        }(),
    ];
  }

  static MomentSummary summarize(List<RankedMoment> moments) => MomentSummary(
      moments.length, moments.map((m) => m.moment.videoId).toSet().length);
}


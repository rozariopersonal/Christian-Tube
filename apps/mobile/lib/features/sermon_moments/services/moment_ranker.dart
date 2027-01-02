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
  static const double defaultRelativeCutoff = 0.25;
  static const double defaultLexicalCheckFloor = 0.018;
  static const int defaultMaxPerVideo = 2;
  static const int mergeGapSeconds = 15;

  final double minScore;
  final double relativeCutoff;
  final int maxPerVideo;
  const MomentRanker({
    this.minScore = defaultMinScore,
    this.relativeCutoff = defaultRelativeCutoff,
    this.maxPerVideo = defaultMaxPerVideo,
  });

  List<RankedMoment> rank(
    List<SermonMoment> input, {
    String? query,
    String? expandedQuery,
    bool reranked = false,
  }) {
    if (reranked) return _rankPreservingOrder(input);
    final normalizedQuery = (query ?? '').trim().toLowerCase();
    final tokens = _queryTokens(normalizedQuery);
    final normalizedExpanded = (expandedQuery ?? '').trim().toLowerCase();
    final lexicalTokens = (normalizedExpanded.isNotEmpty &&
            normalizedExpanded != normalizedQuery)
        ? <String>{...tokens, ..._queryTokens(normalizedExpanded)}
            .toList(growable: false)
        : tokens;

    final scored = <(SermonMoment, double)>[];
    for (final m in input) {
      if (m.score <= 0 || m.score < minScore) continue;
      final haystack = '${m.title} ${m.quote}'.toLowerCase();
      if (lexicalTokens.isNotEmpty &&
          m.score < defaultLexicalCheckFloor &&
          !_hasAnyTokenMatch(haystack, lexicalTokens)) {
        continue;
      }
      final boosted = _boostedScore(m.score, haystack, normalizedQuery, tokens);
      scored.add((m, boosted));
    }
    if (scored.isEmpty) return const [];
    scored.sort((a, b) => b.$2.compareTo(a.$2));

    final topRaw = scored.first.$2;
    final relFloor = topRaw * relativeCutoff;
    final kept = <(SermonMoment, double)>[];
    final perVideo = <String, int>{};
    for (final entry in scored) {
      if (entry.$2 < relFloor) break;
      final m = entry.$1;
      final overlaps = kept.any((k) =>
          k.$1.videoId == m.videoId &&
          m.startSeconds <= k.$1.endSeconds + mergeGapSeconds &&
          k.$1.startSeconds <= m.endSeconds + mergeGapSeconds);
      if (overlaps) continue;
      final n = perVideo[m.videoId] ?? 0;
      if (n >= maxPerVideo) continue;
      perVideo[m.videoId] = n + 1;
      kept.add(entry);
    }
    if (kept.isEmpty) return const [];
    final top = kept.first.$2;
    return [
      for (var i = 0; i < kept.length; i++)
        () {
          final rel = top <= 0 ? 0.0 : (kept[i].$2 / top).clamp(0.0, 1.0);
          final tier = (i == 0 || rel >= 0.92)
              ? MomentTier.best
              : rel >= 0.75
                  ? MomentTier.strong
                  : MomentTier.related;
          return RankedMoment(
            moment: kept[i].$1,
            rank: i + 1,
            tier: tier,
            relevance: rel,
          );
        }(),
    ];
  }

  /// Server-reranked input is already best-first: keep that order, only merge
  /// overlapping same-video moments and cap results per video. Tiers follow
  /// position because reranked order no longer matches the raw vector score.
  List<RankedMoment> _rankPreservingOrder(List<SermonMoment> input) {
    final topScore = input.fold<double>(0, (a, m) => m.score > a ? m.score : a);
    final relFloor = topScore * relativeCutoff;
    final kept = <SermonMoment>[];
    final perVideo = <String, int>{};
    for (final m in input) {
      if (m.score <= 0 || m.score < minScore || m.score < relFloor) continue;
      if (_overlapsKept(kept, m)) continue;
      final n = perVideo[m.videoId] ?? 0;
      if (n >= maxPerVideo) continue;
      perVideo[m.videoId] = n + 1;
      kept.add(m);
    }
    return [
      for (var i = 0; i < kept.length; i++)
        RankedMoment(
          moment: kept[i],
          rank: i + 1,
          tier: i == 0
              ? MomentTier.best
              : i < 3
                  ? MomentTier.strong
                  : MomentTier.related,
          relevance: (1.0 - i / kept.length).clamp(0.0, 1.0),
        ),
    ];
  }

  static bool _overlapsKept(List<SermonMoment> kept, SermonMoment m) =>
      kept.any((k) =>
          k.videoId == m.videoId &&
          m.startSeconds <= k.endSeconds + mergeGapSeconds &&
          k.startSeconds <= m.endSeconds + mergeGapSeconds);

  static List<String> _queryTokens(String normalizedQuery) {
    if (normalizedQuery.isEmpty) return const [];
    final all = normalizedQuery
        .split(RegExp(r'[^a-z0-9]+'))
        .where((t) => t.isNotEmpty)
        .toList(growable: false);
    final long = all.where((t) => t.length >= 3).toList(growable: false);
    return long.isNotEmpty ? long : all;
  }

  static bool _hasAnyTokenMatch(String haystack, List<String> tokens) =>
      tokens.any((t) => haystack.contains(t));

  static double _boostedScore(
    double baseScore,
    String haystack,
    String normalizedQuery,
    List<String> tokens,
  ) {
    if (normalizedQuery.isEmpty || tokens.isEmpty) return baseScore;
    if (normalizedQuery.length >= 4 && haystack.contains(normalizedQuery)) {
      return baseScore * 1.35;
    }
    final matched = tokens.where(haystack.contains).length;
    if (matched == 0) return baseScore;
    if (matched == tokens.length) return baseScore * 1.20;
    return baseScore * (1.0 + 0.10 * (matched / tokens.length));
  }

  static MomentSummary summarize(List<RankedMoment> moments) => MomentSummary(
      moments.length, moments.map((m) => m.moment.videoId).toSet().length);
}


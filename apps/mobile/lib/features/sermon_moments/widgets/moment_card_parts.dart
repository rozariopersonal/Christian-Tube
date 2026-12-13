import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../services/moment_highlighter.dart';
import '../services/moment_ranker.dart';

/// Thumbnail with rank badge and timestamp badge.
class MomentThumbnail extends StatelessWidget {
  final RankedMoment ranked;
  final double width;

  const MomentThumbnail({super.key, required this.ranked, required this.width});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final best = ranked.tier == MomentTier.best;
    final badgeBg = tokens.scrim.withValues(alpha: 0.8);
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        width: width,
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(
                color: tokens.surfaceVariant,
                child: Image.network(
                  'https://img.youtube.com/vi/${ranked.moment.videoId}/hqdefault.jpg',
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                ),
              ),
              Positioned(
                left: 4,
                top: 4,
                child: Container(
                  width: 22,
                  height: 22,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: best ? context.accent : badgeBg,
                    shape: BoxShape.circle,
                    border: Border.all(color: tokens.onScrim, width: 1.5),
                  ),
                  child: Text(
                    '${ranked.rank}',
                    textScaler: TextScaler.noScaling,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: best
                          ? Theme.of(context).colorScheme.onPrimary
                          : tokens.onScrim,
                    ),
                  ),
                ),
              ),
              Positioned(
                right: 4,
                bottom: 4,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                  decoration: BoxDecoration(
                    color: badgeBg,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.play_arrow_rounded,
                          size: 11, color: tokens.onScrim),
                      const SizedBox(width: 2),
                      Text(
                        ranked.moment.timestamp,
                        textScaler: TextScaler.noScaling,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          color: tokens.onScrim,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Tier pill: Best match / Strong match / Related.
class MomentTierPill extends StatelessWidget {
  final MomentTier tier;
  const MomentTierPill({super.key, required this.tier});

  static String labelFor(MomentTier t) => switch (t) {
        MomentTier.best => 'Best match',
        MomentTier.strong => 'Strong match',
        MomentTier.related => 'Related',
      };

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;
    final (bg, fg) = switch (tier) {
      MomentTier.best => (accent, Theme.of(context).colorScheme.onPrimary),
      MomentTier.strong => (accent.withValues(alpha: 0.16), accent),
      MomentTier.related => (tokens.surfaceVariant, tokens.onSurfaceMuted),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration:
          BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (tier == MomentTier.best) ...[
            Icon(Icons.star_rounded, size: 12, color: fg),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              labelFor(tier),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: 13, fontWeight: FontWeight.w700, color: fg),
            ),
          ),
        ],
      ),
    );
  }
}

/// Quote block with matched query terms highlighted.
class MomentQuote extends StatelessWidget {
  final String quote;
  final String query;
  const MomentQuote({super.key, required this.quote, required this.query});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;
    final base = Theme.of(context)
        .textTheme
        .bodyMedium
        ?.copyWith(color: tokens.onSurface, height: 1.45);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(4),
          bottomLeft: Radius.circular(4),
          topRight: Radius.circular(8),
          bottomRight: Radius.circular(8),
        ),
        border: Border(left: BorderSide(color: accent, width: 3)),
      ),
      child: Text.rich(
        TextSpan(
          style: base,
          children: [
            const TextSpan(text: '“'),
            for (final s in splitHighlights(quote.trim(), query))
              TextSpan(
                text: s.text,
                style: s.isMatch
                    ? TextStyle(
                        backgroundColor: accent.withValues(alpha: 0.25),
                        fontWeight: FontWeight.w600,
                      )
                    : null,
              ),
            const TextSpan(text: '”'),
          ],
        ),
        maxLines: 6,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

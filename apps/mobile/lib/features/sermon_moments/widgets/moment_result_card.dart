import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../services/moment_ranker.dart';
import 'moment_card_parts.dart';

/// One ranked sermon moment: thumbnail, meta, quote and actions.
class MomentResultCard extends StatelessWidget {
  final RankedMoment ranked;
  final String query;
  final VoidCallback onPlay;
  final VoidCallback onShare;

  const MomentResultCard({
    super.key,
    required this.ranked,
    required this.query,
    required this.onPlay,
    required this.onShare,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final accent = context.accent;
    final m = ranked.moment;
    final best = ranked.tier == MomentTier.best;
    final width = MediaQuery.sizeOf(context).width < 340 ? 110.0 : 140.0;

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 4),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: best ? accent : tokens.surfaceBorder,
          width: best ? 2 : 1,
        ),
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onPlay,
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    MomentThumbnail(ranked: ranked, width: width),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            m.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                              color: tokens.onSurface,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            m.channelName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall
                                ?.copyWith(color: tokens.onSurfaceMuted),
                          ),
                          const SizedBox(height: 6),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: MomentTierPill(tier: ranked.tier),
                          ),
                          const SizedBox(height: 6),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(2),
                            child: LinearProgressIndicator(
                              value: ranked.relevance.clamp(0.0, 1.0),
                              minHeight: 3,
                              color: accent,
                              backgroundColor: tokens.surfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                MomentQuote(quote: m.quote, query: query),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: onPlay,
                        style: FilledButton.styleFrom(
                          backgroundColor: tokens.onSurface,
                          foregroundColor: tokens.surface,
                          minimumSize: const Size(0, 34),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8)),
                        ),
                        icon: const Icon(Icons.play_arrow_rounded, size: 16),
                        label: Text(
                          'Play from ${m.timestamp}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      tooltip: 'Share moment',
                      onPressed: onShare,
                      style: IconButton.styleFrom(
                        backgroundColor: tokens.surfaceVariant,
                        foregroundColor: tokens.onSurface,
                        minimumSize: const Size(40, 34),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8)),
                      ),
                      icon: const Icon(Icons.share_outlined, size: 16),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

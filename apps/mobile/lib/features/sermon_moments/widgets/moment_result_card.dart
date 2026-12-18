import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../services/moment_ranker.dart';
import 'moment_card_parts.dart';

/// One sermon moment: thumbnail, meta, quote and actions.
class MomentResultCard extends StatelessWidget {
  final RankedMoment ranked;
  final String query;
  final VoidCallback onPlay;
  final VoidCallback onShare;
  final bool compactSearch;

  const MomentResultCard({
    super.key,
    required this.ranked,
    required this.query,
    required this.onPlay,
    required this.onShare,
    this.compactSearch = false,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final m = ranked.moment;
    final width = compactSearch ? 58.0 : MediaQuery.sizeOf(context).width < 340 ? 110.0 : 140.0;

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 4),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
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
                    if (compactSearch)
                      Container(
                        width: width,
                        height: 44,
                        decoration: BoxDecoration(
                          color: tokens.surfaceVariant,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(Icons.play_arrow_rounded),
                      )
                    else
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
                            compactSearch ? '${m.channelName} · ${m.timestamp}' : m.channelName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall
                                ?.copyWith(color: tokens.onSurfaceMuted),
                          ),
                        ],
                      ),
                    ),
                    if (compactSearch)
                      IconButton(
                        tooltip: 'Share moment',
                        onPressed: onShare,
                        icon: const Icon(Icons.share_outlined, size: 16),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                MomentQuote(quote: m.quote),
                if (!compactSearch) const SizedBox(height: 10),
                if (!compactSearch) Row(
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

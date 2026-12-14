import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/moment_playback_context.dart';
import '../services/moment_ranker.dart';
import 'moment_banner.dart';

/// "More moments" queue below the active moment banner; highlights the current row.
class MomentListSection extends StatelessWidget {
  final MomentPlaybackContext momentContext;
  final ValueChanged<int> onSelect;

  const MomentListSection({
    super.key,
    required this.momentContext,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final c = momentContext;
    final count = c.moments.length;
    final countLabel = count == 1 ? '1 result' : '$count results';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'More moments',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.titleSmall?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              countLabel,
              style: theme.textTheme.bodySmall?.copyWith(
                color: tokens.onSurfaceMuted,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        for (var i = 0; i < c.moments.length; i++)
          _MomentQueueRow(
            key: ValueKey('moment-row-$i'),
            moment: c.moments[i],
            current: i == c.index,
            onTap: () => onSelect(i),
          ),
      ],
    );
  }
}

class _MomentQueueRow extends StatelessWidget {
  final RankedMoment moment;
  final bool current;
  final VoidCallback onTap;

  const _MomentQueueRow({
    super.key,
    required this.moment,
    required this.current,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final m = moment.moment;
    final bgColor =
        current ? primary.withValues(alpha: 0.12) : tokens.surface;

    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        color: bgColor,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _TimestampBadge(
                  time: formatMomentTime(m.startSeconds),
                  current: current,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        m.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: current ? primary : tokens.onSurface,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        m.quote,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TimestampBadge extends StatelessWidget {
  final String time;
  final bool current;

  const _TimestampBadge({
    required this.time,
    required this.current,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final onPrimary = theme.colorScheme.onPrimary;

    return Container(
      margin: const EdgeInsets.only(top: 2),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: current ? primary : tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (current) ...[
            Icon(Icons.play_arrow_rounded, size: 13, color: onPrimary),
            const SizedBox(width: 2),
          ],
          Text(
            time,
            style: theme.textTheme.labelSmall?.copyWith(
              color: current ? onPrimary : tokens.onSurface,
              fontWeight: FontWeight.w600,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

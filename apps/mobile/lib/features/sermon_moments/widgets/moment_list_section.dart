import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/moment_playback_context.dart';
import '../services/moment_ranker.dart';
import 'moment_banner.dart';

/// Collapsible "More moments" queue below the active moment banner; highlights the current row.
class MomentListSection extends StatefulWidget {
  final MomentPlaybackContext momentContext;
  final ValueChanged<int> onSelect;

  const MomentListSection({
    super.key,
    required this.momentContext,
    required this.onSelect,
  });

  @override
  State<MomentListSection> createState() => _MomentListSectionState();
}

class _MomentListSectionState extends State<MomentListSection> {
  bool _expanded = true;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final c = widget.momentContext;
    final count = c.moments.length;
    final nextIdx = c.index + 1;
    final nextMoment = nextIdx < count ? c.moments[nextIdx].moment : null;

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => setState(() => _expanded = !_expanded),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'More moments · ${c.index + 1} / $count',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if (nextMoment != null) ...[
                          const SizedBox(height: 2),
                          Text(
                            'Next: ${nextMoment.title} · ${formatMomentTime(nextMoment.startSeconds)}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: tokens.surfaceVariant,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      _expanded
                          ? Icons.expand_more_rounded
                          : Icons.chevron_right_rounded,
                      size: 18,
                      color: tokens.onSurface,
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_expanded)
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < c.moments.length; i++)
                    _MomentQueueRow(
                      key: ValueKey('moment-row-$i'),
                      moment: c.moments[i],
                      current: i == c.index,
                      onTap: () => widget.onSelect(i),
                    ),
                ],
              ),
            ),
        ],
      ),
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
        current ? primary.withValues(alpha: 0.12) : tokens.background;
    final borderColor = current ? primary : tokens.surfaceBorder;

    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        color: bgColor,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: BorderSide(color: borderColor),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    _TimestampBadge(
                      time: formatMomentTime(m.startSeconds),
                      current: current,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            m.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: current ? primary : tokens.onSurface,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          if (m.channelName.isNotEmpty)
                            Text(
                              m.channelName,
                              maxLines: 1,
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
                if (m.quote.trim().isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    '“${m.quote.trim()}”',
                    maxLines: 4,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: tokens.onSurfaceMuted,
                      height: 1.4,
                    ),
                  ),
                ],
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

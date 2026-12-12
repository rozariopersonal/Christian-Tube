import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/moment_playback_context.dart';
import '../services/moment_ranker.dart';
import 'moment_banner.dart';

/// "More moments for “query”" rows; the current one is outlined.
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'More moments for “${c.query}”',
          style: theme.textTheme.titleSmall?.copyWith(color: tokens.onSurface),
        ),
        const SizedBox(height: 8),
        for (var i = 0; i < c.moments.length; i++)
          _Row(
            key: ValueKey('moment-row-$i'),
            moment: c.moments[i],
            current: i == c.index,
            onTap: () => onSelect(i),
          ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  final RankedMoment moment;
  final bool current;
  final VoidCallback onTap;
  const _Row({
    super.key,
    required this.moment,
    required this.current,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final m = moment.moment;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: current ? theme.colorScheme.primary : tokens.surfaceBorder,
              width: current ? 2 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                m.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurface, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 2),
              Text(
                '${formatMomentTime(m.startSeconds)} · '
                '${momentTierLabel(moment.tier)}'
                '${current ? ' · Now playing' : ''}',
                style: theme.textTheme.labelSmall
                    ?.copyWith(color: tokens.onSurfaceMuted),
              ),
              const SizedBox(height: 4),
              Text(
                m.quote,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall
                    ?.copyWith(color: tokens.onSurfaceMuted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}


import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/moment_playback_context.dart';
import '../services/moment_ranker.dart';

String momentTierLabel(MomentTier t) => switch (t) {
      MomentTier.best => 'Best match',
      MomentTier.strong => 'Strong match',
      MomentTier.related => 'Related',
    };

String formatMomentTime(int seconds) {
  final h = seconds ~/ 3600;
  final m = (seconds % 3600) ~/ 60;
  final s = seconds % 60;
  final mm = m.toString().padLeft(h > 0 ? 2 : 1, '0');
  final ss = s.toString().padLeft(2, '0');
  return h > 0 ? '$h:$mm:$ss' : '$mm:$ss';
}

/// Banner under the player describing the active moment with controls.
class MomentBanner extends StatelessWidget {
  final MomentPlaybackContext momentContext;
  final VoidCallback? onPrevious;
  final VoidCallback onReplay;
  final VoidCallback? onNext;

  const MomentBanner({
    super.key,
    required this.momentContext,
    required this.onPrevious,
    required this.onReplay,
    required this.onNext,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final c = momentContext;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Moment ${c.index + 1} of ${c.moments.length} · “${c.query}” · '
            '${momentTierLabel(c.current.tier)}',
            style: theme.textTheme.labelMedium
                ?.copyWith(color: theme.colorScheme.primary),
          ),
          const SizedBox(height: 6),
          Text(
            '“${c.current.moment.quote}”',
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodyMedium
                ?.copyWith(color: tokens.onSurface, fontStyle: FontStyle.italic),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              OutlinedButton.icon(
                onPressed: onPrevious,
                icon: const Icon(Icons.skip_previous),
                label: const Text('Previous'),
              ),
              OutlinedButton.icon(
                onPressed: onReplay,
                icon: const Icon(Icons.replay),
                label: const Text('Replay'),
              ),
              OutlinedButton.icon(
                onPressed: onNext,
                icon: const Icon(Icons.skip_next),
                label: const Text('Next'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

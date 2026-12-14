import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/moment_playback_context.dart';

String formatMomentTime(int seconds) {
  final h = seconds ~/ 3600;
  final m = (seconds % 3600) ~/ 60;
  final s = seconds % 60;
  final mm = m.toString().padLeft(h > 0 ? 2 : 1, '0');
  final ss = s.toString().padLeft(2, '0');
  return h > 0 ? '$h:$mm:$ss' : '$mm:$ss';
}

/// Active sermon moment card under the player with single-row controls.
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
    final primary = theme.colorScheme.primary;
    final c = momentContext;
    final startTime = formatMomentTime(c.current.moment.startSeconds);

    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Container(
        decoration: BoxDecoration(
          color: tokens.surface,
        ),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(width: 3, color: primary),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _BannerHeader(
                        index: c.index + 1,
                        total: c.moments.length,
                        startTime: startTime,
                        query: c.query,
                      ),
                      const SizedBox(height: 10),
                      Text(
                        '“${c.current.moment.quote}”',
                        maxLines: 4,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurface,
                          height: 1.45,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: _TransportButton(
                              icon: Icons.skip_previous_rounded,
                              label: 'Prev',
                              onPressed: onPrevious,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: _TransportButton(
                              icon: Icons.replay_rounded,
                              label: 'Replay',
                              emphasize: true,
                              onPressed: onReplay,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: _TransportButton(
                              icon: Icons.skip_next_rounded,
                              label: 'Next',
                              trailingIcon: true,
                              onPressed: onNext,
                            ),
                          ),
                        ],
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

class _BannerHeader extends StatelessWidget {
  final int index;
  final int total;
  final String startTime;
  final String query;

  const _BannerHeader({
    required this.index,
    required this.total,
    required this.startTime,
    required this.query,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;

    return Row(
      children: [
        Flexible(
          flex: 0,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: primary.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '$index / $total',
              maxLines: 1,
              style: theme.textTheme.labelMedium?.copyWith(
                color: primary,
                fontWeight: FontWeight.w600,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ),
        const SizedBox(width: 6),
        Flexible(
          flex: 0,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              startTime,
              maxLines: 1,
              style: theme.textTheme.labelMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w500,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            '“$query”',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.end,
            style: theme.textTheme.bodySmall?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
        ),
      ],
    );
  }
}

class _TransportButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool emphasize;
  final bool trailingIcon;
  final VoidCallback? onPressed;

  const _TransportButton({
    required this.icon,
    required this.label,
    this.emphasize = false,
    this.trailingIcon = false,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final enabled = onPressed != null;

    final bgColor = emphasize
        ? primary.withValues(alpha: 0.14)
        : tokens.surfaceVariant;
    final fgColor = !enabled
        ? tokens.onSurfaceDisabled
        : (emphasize ? primary : tokens.onSurface);

    final iconWidget = Icon(icon, size: 16, color: fgColor);
    final labelWidget = Text(
      label,
      maxLines: 1,
      style: theme.textTheme.labelMedium?.copyWith(
        color: fgColor,
        fontWeight: emphasize ? FontWeight.w600 : FontWeight.w500,
      ),
    );

    return Material(
      color: bgColor,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onPressed,
        child: SizedBox(
          height: 36,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: trailingIcon
                    ? [labelWidget, const SizedBox(width: 4), iconWidget]
                    : [iconWidget, const SizedBox(width: 4), labelWidget],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

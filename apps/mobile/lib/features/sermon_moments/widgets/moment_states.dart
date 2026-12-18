import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../search/widgets/search_chip_button.dart';

/// Skeleton cards shown while moments load.
class MomentShimmer extends StatelessWidget {
  const MomentShimmer({super.key});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    Widget bar(double h, {double? w}) => Container(
          height: h,
          width: w,
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(8),
          ),
        );
    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SingleChildScrollView(
        physics: const NeverScrollableScrollPhysics(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 14, 4, 6),
              child: Text(
                'Finding the closest moments…',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: tokens.onSurfaceMuted,
                      fontWeight: FontWeight.w600,
                    ),
              ),
            ),
            for (var i = 0; i < 4; i++)
              Container(
                margin: const EdgeInsets.symmetric(vertical: 4),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: tokens.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: tokens.surfaceBorder),
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        SizedBox(
                          width: 110,
                          child: AspectRatio(
                            aspectRatio: 16 / 9,
                            child: bar(double.infinity),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              bar(14),
                              const SizedBox(height: 8),
                              bar(12, w: 80),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    bar(48),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Shared centered message layout for empty / error states.
class _MomentMessage extends StatelessWidget {
  final IconData icon;
  final String title;
  final String body;
  final String actionLabel;
  final VoidCallback onAction;

  const _MomentMessage({
    required this.icon,
    required this.title,
    required this.body,
    required this.actionLabel,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 32, color: tokens.onSurfaceMuted),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              body,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium
                  ?.copyWith(color: tokens.onSurfaceMuted),
            ),
            const SizedBox(height: 14),
            SearchChipButton(
              useOnboardingStyle: true,
              label: actionLabel,
              selected: true,
              onTap: onAction,
            ),
          ],
        ),
      ),
    );
  }
}

/// No matching moments, with a fallback to video search.
class MomentEmptyState extends StatelessWidget {
  final VoidCallback onSearchVideos;
  const MomentEmptyState({super.key, required this.onSearchVideos});

  @override
  Widget build(BuildContext context) => _MomentMessage(
        icon: Icons.graphic_eq_rounded,
        title: 'No matching moments',
        body:
            'Try fewer or simpler words, or describe the idea instead of a quote.',
        actionLabel: 'Search videos instead',
        onAction: onSearchVideos,
      );
}

/// Moment search failed; offers Retry.
class MomentErrorState extends StatelessWidget {
  final VoidCallback onRetry;
  const MomentErrorState({super.key, required this.onRetry});

  @override
  Widget build(BuildContext context) => _MomentMessage(
        icon: Icons.wifi_off_rounded,
        title: "Can't reach moment search",
        body: 'Check your connection and try again.',
        actionLabel: 'Retry',
        onAction: onRetry,
      );
}

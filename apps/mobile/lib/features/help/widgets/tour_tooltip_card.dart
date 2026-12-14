import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';

/// Floating tooltip card rendered inside [TourSpotlightOverlay] for the active
/// guided tour step.
class TourTooltipCard extends StatelessWidget {
  final String tourName;
  final int stepIndex;
  final int totalSteps;
  final String title;
  final String description;
  final String skipLabel;
  final String backLabel;
  final String nextLabel;
  final String doneLabel;
  final VoidCallback onNext;
  final VoidCallback? onBack;
  final VoidCallback onSkip;
  final double maxWidth;

  const TourTooltipCard({
    super.key,
    required this.tourName,
    required this.stepIndex,
    required this.totalSteps,
    required this.title,
    required this.description,
    required this.skipLabel,
    required this.backLabel,
    required this.nextLabel,
    required this.doneLabel,
    required this.onNext,
    this.onBack,
    required this.onSkip,
    this.maxWidth = 320,
  });

  bool get _isLastStep => stepIndex >= totalSteps - 1;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;
    final theme = Theme.of(context);
    final textTheme = theme.textTheme;
    final colorScheme = theme.colorScheme;

    return ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: Material(
        type: MaterialType.transparency,
        child: Container(
          padding: const EdgeInsets.all(AppDimens.lg),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: tokens.scrim.withValues(alpha: 0.25),
                blurRadius: 20,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  Expanded(
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppDimens.sm,
                          vertical: AppDimens.xs,
                        ),
                        decoration: BoxDecoration(
                          color: accent.withValues(alpha: 0.14),
                          borderRadius:
                              BorderRadius.circular(AppDimens.radiusPill),
                        ),
                        child: Text(
                          '$tourName · ${stepIndex + 1} / $totalSteps',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.labelMedium?.copyWith(
                            color: accent,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppDimens.sm),
                  TextButton(
                    onPressed: onSkip,
                    style: TextButton.styleFrom(
                      foregroundColor: tokens.onSurfaceMuted,
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppDimens.sm,
                        vertical: AppDimens.xs,
                      ),
                      minimumSize: const Size(0, 36),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    child: Text(skipLabel),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.sm),
              Text(
                title,
                style: textTheme.titleSmall?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                description,
                style: textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  height: 1.45,
                ),
              ),
              const SizedBox(height: AppDimens.md),
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: AppDimens.sm,
                  runSpacing: AppDimens.sm,
                  children: <Widget>[
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: List<Widget>.generate(totalSteps, (int index) {
                        final isActive = index == stepIndex;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOutCubic,
                          margin: EdgeInsets.only(
                            right: index == totalSteps - 1 ? 0 : AppDimens.xs,
                          ),
                          height: 6,
                          width: isActive ? 16 : 6,
                          decoration: BoxDecoration(
                            color: isActive ? accent : tokens.surfaceBorder,
                            borderRadius:
                                BorderRadius.circular(AppDimens.radiusPill),
                          ),
                        );
                      }),
                    ),
                    Wrap(
                      spacing: AppDimens.sm,
                      runSpacing: AppDimens.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: <Widget>[
                        if (stepIndex > 0)
                          OutlinedButton(
                            onPressed: onBack,
                            style: OutlinedButton.styleFrom(
                              foregroundColor: tokens.onSurface,
                              side: BorderSide(color: tokens.surfaceBorder),
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppDimens.md,
                                vertical: AppDimens.xs,
                              ),
                              minimumSize: const Size(0, 36),
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            child: Text(backLabel),
                          ),
                        FilledButton(
                          onPressed: onNext,
                          style: FilledButton.styleFrom(
                            backgroundColor: accent,
                            foregroundColor: colorScheme.onPrimary,
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppDimens.md,
                              vertical: AppDimens.xs,
                            ),
                            minimumSize: const Size(0, 36),
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          ),
                          child: Text(_isLastStep ? doneLabel : nextLabel),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

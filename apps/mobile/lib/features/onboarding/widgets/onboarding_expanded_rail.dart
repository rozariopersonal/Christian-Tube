import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import 'onboarding_stepper_header.dart';

/// Left 272dp navigation rail and live setup summary for `expanded` screens.
class OnboardingExpandedRail extends StatelessWidget {
  final int currentStep;
  final String languageNames;
  final int followedChannelsCount;
  final String primaryBibleId;
  final String activeFontLabel;
  final String themeModeLabel;
  final ValueChanged<int> onJumpToStep;

  const OnboardingExpandedRail({
    super.key,
    required this.currentStep,
    required this.languageNames,
    required this.followedChannelsCount,
    required this.primaryBibleId,
    required this.activeFontLabel,
    required this.themeModeLabel,
    required this.onJumpToStep,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Container(
      width: 272,
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(right: BorderSide(color: tokens.surfaceBorder)),
      ),
      padding: const EdgeInsets.all(AppDimens.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: context.primary.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppDimens.radiusSm),
                ),
                child: Image.asset(
                  'assets/logo.png',
                  height: 22,
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => Icon(
                    Icons.menu_book_rounded,
                    size: 18,
                    color: context.primary,
                  ),
                ),
              ),
              const SizedBox(width: AppDimens.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      AppConfig.appName,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: tokens.onSurface,
                      ),
                    ),
                    Text(
                      'Quick Start Setup',
                      style: textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppDimens.lg),
          Expanded(
            child: ListView.separated(
              itemCount: kOnboardingSteps.length,
              separatorBuilder: (_, __) => const SizedBox(height: AppDimens.xs),
              itemBuilder: (context, index) {
                final step = kOnboardingSteps[index];
                final isActive = currentStep == step.num;
                final isDone = currentStep > step.num;
                return InkWell(
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                  onTap: () => onJumpToStep(step.num),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppDimens.sm,
                      vertical: AppDimens.sm,
                    ),
                    decoration: BoxDecoration(
                      color: isActive
                          ? context.primary.withValues(alpha: 0.10)
                          : null,
                      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                      border: Border.all(
                        color: isActive
                            ? context.primary
                            : tokens.surfaceBorder.withValues(alpha: 0),
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 28,
                          height: 28,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: isActive
                                ? context.primary
                                : isDone
                                    ? context.primary.withValues(alpha: 0.16)
                                    : tokens.surfaceVariant,
                          ),
                          alignment: Alignment.center,
                          child: isDone
                              ? Icon(
                                  Icons.check_rounded,
                                  size: 15,
                                  color: context.primary,
                                )
                              : Text(
                                  '${step.num}',
                                  style: textTheme.labelMedium?.copyWith(
                                    fontWeight: FontWeight.w700,
                                    color: isActive
                                        ? colorScheme.onPrimary
                                        : tokens.onSurfaceMuted,
                                  ),
                                ),
                        ),
                        const SizedBox(width: AppDimens.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                step.title,
                                overflow: TextOverflow.ellipsis,
                                style: textTheme.labelLarge?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: isActive
                                      ? tokens.onSurface
                                      : tokens.onSurfaceMuted,
                                ),
                              ),
                              Text(
                                step.subtitle,
                                overflow: TextOverflow.ellipsis,
                                style: textTheme.bodySmall?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: AppDimens.md),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(AppDimens.md),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(AppDimens.radiusMd),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Your Setup',
                  style: textTheme.labelLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurface,
                  ),
                ),
                Divider(height: AppDimens.md, color: tokens.surfaceBorder),
                _SummaryRow(label: 'Languages', value: languageNames),
                _SummaryRow(
                  label: 'Channels',
                  value: '$followedChannelsCount following',
                ),
                _SummaryRow(
                  label: 'Bible',
                  value: primaryBibleId.isEmpty ? 'None' : primaryBibleId,
                ),
                _SummaryRow(label: 'Font', value: activeFontLabel),
                _SummaryRow(label: 'Theme', value: themeModeLabel),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  final String label;
  final String value;

  const _SummaryRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Text(
            label,
            style: textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted),
          ),
          const SizedBox(width: AppDimens.sm),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              overflow: TextOverflow.ellipsis,
              style: textTheme.bodySmall?.copyWith(
                fontWeight: FontWeight.w600,
                color: tokens.onSurface,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

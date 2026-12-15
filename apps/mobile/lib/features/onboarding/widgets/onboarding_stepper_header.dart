import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';

class OnboardingStepMeta {
  final int num;
  final String shortLabel;
  final String title;
  final String subtitle;

  const OnboardingStepMeta({
    required this.num,
    required this.shortLabel,
    required this.title,
    required this.subtitle,
  });
}

const List<OnboardingStepMeta> kOnboardingSteps = [
  OnboardingStepMeta(
    num: 1,
    shortLabel: 'Login',
    title: 'Login & Sync',
    subtitle: 'Optional Google backup',
  ),
  OnboardingStepMeta(
    num: 2,
    shortLabel: 'Languages',
    title: 'Languages',
    subtitle: 'Content & ministries',
  ),
  OnboardingStepMeta(
    num: 3,
    shortLabel: 'Channels',
    title: 'Channels',
    subtitle: 'Filtered by language',
  ),
  OnboardingStepMeta(
    num: 4,
    shortLabel: 'Bible',
    title: 'Bible Version',
    subtitle: 'Primary translation',
  ),
  OnboardingStepMeta(
    num: 5,
    shortLabel: 'Fonts',
    title: 'Reader Fonts',
    subtitle: 'Per-language typography',
  ),
  OnboardingStepMeta(
    num: 6,
    shortLabel: 'Theme',
    title: 'Theme & Home',
    subtitle: 'Appearance & start tab',
  ),
];

/// Top step indicator for `compact` (progress bar) and `medium` (clickable step pills).
class OnboardingStepperHeader extends StatelessWidget {
  final int currentStep;
  final ValueChanged<int> onJumpToStep;

  const OnboardingStepperHeader({
    super.key,
    required this.currentStep,
    required this.onJumpToStep,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final screenClass = ScreenClass.of(context);

    if (screenClass == ScreenClass.compact) {
      return SizedBox(
        height: 4,
        width: double.infinity,
        child: LinearProgressIndicator(
          value: currentStep / kOnboardingSteps.length,
          backgroundColor: tokens.surfaceBorder,
          valueColor: AlwaysStoppedAnimation<Color>(context.primary),
        ),
      );
    }

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimens.md,
        vertical: AppDimens.sm,
      ),
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(bottom: BorderSide(color: tokens.surfaceBorder)),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: kOnboardingSteps.map((step) {
            final isActive = currentStep == step.num;
            final isDone = currentStep > step.num;
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppDimens.xs),
              child: InkWell(
                borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                onTap: () => onJumpToStep(step.num),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppDimens.md,
                    vertical: AppDimens.xs + 2,
                  ),
                  decoration: BoxDecoration(
                    color: isActive
                        ? context.primary
                        : isDone
                            ? context.primary.withValues(alpha: 0.12)
                            : tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (isDone) ...[
                        Icon(
                          Icons.check_rounded,
                          size: 14,
                          color: context.primary,
                        ),
                        const SizedBox(width: AppDimens.xs),
                      ] else ...[
                        Text(
                          '${step.num}. ',
                          style: textTheme.labelMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: isActive
                                ? colorScheme.onPrimary
                                : tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                      Text(
                        step.shortLabel,
                        style: textTheme.labelMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: isActive
                              ? colorScheme.onPrimary
                              : isDone
                                  ? context.primary
                                  : tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          }).toList(growable: false),
        ),
      ),
    );
  }
}

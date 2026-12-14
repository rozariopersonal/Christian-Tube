import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';

/// Adaptive onboarding footer action bar:
/// - Step 1: `Continue`
/// - Steps 2–5: `Back` + `Continue`
/// - Step 6: `Back` + `Start Exploring`
class OnboardingPrimaryCta extends StatelessWidget {
  final int currentStep;
  final int totalSteps;
  final bool isSaving;
  final bool isDisabled;
  final VoidCallback? onBack;
  final VoidCallback onNextOrFinish;

  const OnboardingPrimaryCta({
    super.key,
    required this.currentStep,
    this.totalSteps = 6,
    required this.isSaving,
    this.isDisabled = false,
    this.onBack,
    required this.onNextOrFinish,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final isFinalStep = currentStep >= totalSteps;

    return Row(
      children: [
        if (currentStep > 1 && onBack != null) ...[
          OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, AppDimens.minTouchTarget),
              backgroundColor: tokens.surfaceVariant,
              foregroundColor: tokens.onSurface,
              side: BorderSide(color: tokens.surfaceBorder),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimens.radiusMd),
              ),
              padding: const EdgeInsets.symmetric(horizontal: AppDimens.lg),
            ),
            onPressed: isSaving ? null : onBack,
            child: const Text('Back'),
          ),
          const SizedBox(width: AppDimens.sm),
        ],
        Expanded(
          child: FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, AppDimens.minTouchTarget),
              backgroundColor: context.primary,
              foregroundColor: colorScheme.onPrimary,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimens.radiusMd),
              ),
              padding: const EdgeInsets.symmetric(
                horizontal: AppDimens.lg,
                vertical: AppDimens.md + 2,
              ),
            ),
            onPressed: (isSaving || isDisabled) ? null : onNextOrFinish,
            child: isSaving
                ? SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: colorScheme.onPrimary,
                    ),
                  )
                : Text(
                    isFinalStep ? 'Start Exploring' : 'Continue',
                    style: textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: colorScheme.onPrimary,
                    ),
                  ),
          ),
        ),
      ],
    );
  }
}

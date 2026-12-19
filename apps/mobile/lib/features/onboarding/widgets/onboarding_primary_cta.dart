import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../shared/ui/widgets/rounded_action_button.dart';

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
  Widget build(BuildContext context) => Row(
    mainAxisAlignment: MainAxisAlignment.end,
    children: [
      if (currentStep > 1 && onBack != null) ...[
        Flexible(
          child: RoundedActionButton(
            variant: RoundedActionVariant.secondary,
            onPressed: isSaving ? null : onBack,
            child: const Text('Back'),
          ),
        ),
        const SizedBox(width: AppDimens.sm),
      ],
      Flexible(
        child: RoundedActionButton(
          variant: RoundedActionVariant.primary,
          loading: isSaving,
          onPressed: isDisabled ? null : onNextOrFinish,
          child: Text(
            currentStep >= totalSteps ? 'Start Exploring' : 'Continue',
          ),
        ),
      ),
    ],
  );
}

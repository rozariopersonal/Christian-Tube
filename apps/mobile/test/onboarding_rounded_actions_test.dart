import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/widgets/rounded_action_button.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_primary_cta.dart';

void main() {
  for (final tokens in [
    AppTokens.light,
    AppTokens.dark,
    AppTokens.dark.copyWith(
        background: AppTokens.dark.scrim, surface: AppTokens.dark.scrim)
  ]) {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('onboarding actions fit $width ${tokens.background}',
          (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        var next = 0;
        var back = 0;
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          home: Scaffold(
              body: Center(
                  child: OnboardingPrimaryCta(
            currentStep: 2,
            isSaving: false,
            onBack: () => back++,
            onNextOrFinish: () => next++,
          ))),
        ));
        await tester.tap(find.text('Continue'));
        await tester.tap(find.text('Back'));
        expect(next, 1);
        expect(back, 1);
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('loading prevents activation and shows progress', (tester) async {
    var calls = 0;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          body: RoundedActionButton(
        variant: RoundedActionVariant.primary,
        loading: true,
        onPressed: () => calls++,
        child: const Text('Continue'),
      )),
    ));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.tap(find.byType(FilledButton));
    expect(calls, 0);
  });
}

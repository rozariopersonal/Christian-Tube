import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/widgets/sign_in_button_mobile.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_google_signin_card.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_welcome_header.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_reader_fonts_step.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/ui/widgets/rounded_action_button.dart';

void main() {
  for (final size in [
    const Size(320, 568),
    const Size(390, 800),
    const Size(840, 700)
  ]) {
    testWidgets('Splash presents every feature without scrolling at $size',
        (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      var continued = false;
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: Scaffold(
            body: OnboardingWelcomeHeader(onContinue: () => continued = true)),
      ));
      await tester.pumpAndSettle();
      expect(find.byType(Scrollable), findsNothing);
      expect(find.text('Welcome to'), findsOneWidget);
      expect(find.text('AI Assistance'), findsNWidgets(3));
      expect(find.text('CFC Videos, Audio & Shorts'), findsOneWidget);
      expect(find.text('CFC Books & Articles'), findsOneWidget);
      expect(find.text('The Bible'), findsOneWidget);
      expect(find.text('Words'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Continue'));
      expect(continued, isTrue);
    });
  }

  testWidgets(
      'Branded login has a contrasting Google button above guest action',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          body: OnboardingBrandSurface(
        child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
          OnboardingGoogleSignInCard(
              user: null, isLoading: false, isCheckingReturningUser: false),
          RoundedActionButton(
              variant: RoundedActionVariant.text,
              onPressed: () {},
              child: const Text('Continue as guest')),
        ])),
      )),
    ));
    await tester.pump();
    final button = find.byType(SignInButtonMobile);
    final scheme = Theme.of(tester.element(button)).colorScheme;
    expect(scheme.primary, PromoPosterPalette.cream);
    expect(scheme.onPrimary, PromoPosterPalette.bannerTop);
    expect(tester.getTopLeft(button).dy,
        lessThan(tester.getTopLeft(find.text('Continue as guest')).dy));
    expect(tester.takeException(), isNull);
  });
  testWidgets('Font page shows position and navigation above the preview',
      (tester) async {
    final appearance = ReaderAppearance(persist: false);
    addTearDown(appearance.dispose);
    String? selected;
    var retried = false;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          body: SingleChildScrollView(
        child: OnboardingReaderFontsStep(
          selectedLanguages: const {'en', 'ta'},
          selectedFontsByLanguage: const {'en': 'Lora'},
          appearance: appearance,
          fontPage: 0,
          fontLoadStatus: 'failed',
          onSelectFont: (_, id) => selected = id,
          onFontSizeChanged: (_) {},
          onLineHeightChanged: (_) {},
          onLetterSpacingChanged: (_) {},
          onRetry: () => retried = true,
        ),
      )),
    ));
    expect(find.text('Font 1 of 2'), findsOneWidget);
    final position = find.textContaining(' / ');
    expect(position, findsOneWidget);
    expect(tester.getTopLeft(position).dy,
        lessThan(tester.getTopLeft(find.textContaining('Preview ·')).dy));
    await tester.tap(find.text('Next font'));
    expect(selected, isNotNull);
    await tester.ensureVisible(find.text('Retry download'));
    await tester.tap(find.text('Retry download'));
    expect(retried, isTrue);
  });
}

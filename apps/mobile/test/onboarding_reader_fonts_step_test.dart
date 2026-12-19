import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_reader_fonts_step.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [
      AppTokens.light,
      AppTokens.dark,
      AppTokens.dark.copyWith(
          background: const Color(0xff000000), surface: const Color(0xff0a0a0a))
    ]) {
      testWidgets('reader settings at $width, dark=${tokens.isDark}',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final appearance = ReaderAppearance(persist: false);
        addTearDown(appearance.dispose);
        double? size;
        double? spacing;
        String? selected;
        Widget page(int index) => MaterialApp(
              theme: ThemeData(
                  brightness:
                      tokens.isDark ? Brightness.dark : Brightness.light,
                  extensions: [tokens]),
              home: Scaffold(
                  body: SingleChildScrollView(
                      child: OnboardingReaderFontsStep(
                selectedLanguages: const {'en', 'ta'},
                selectedFontsByLanguage: const {'en': 'Lora'},
                appearance: appearance,
                fontPage: index,
                fontLoadStatus: 'ready',
                onSelectFont: (_, font) => selected = font,
                onFontSizeChanged: (v) => size = v,
                onLineHeightChanged: (_) {},
                onLetterSpacingChanged: (v) => spacing = v,
                onRetry: () {},
              ))),
            );
        await tester.pumpWidget(page(-1));
        expect(find.text('Reader Text'), findsOneWidget);
        await tester.ensureVisible(find.text('A⁺'));
        await tester.tap(find.text('A⁺'));
        await tester.pump();
        expect(size, 18);
        await tester.ensureVisible(find.text('Wide'));
        await tester.tap(find.text('Wide'));
        expect(spacing, 0.5);
        await tester.pumpWidget(page(0));
        await tester.tap(find.byType(AppChoiceChip));
        await tester.pumpAndSettle();
        expect(find.byType(MenuItemButton), findsWidgets);
        await tester.tap(find.byType(MenuItemButton).first);
        await tester.pumpAndSettle();
        expect(selected, isNotNull);
        expect(tester.takeException(), isNull);
      });
    }
  }
}

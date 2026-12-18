import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_reader_fonts_step.dart';
import 'package:mobile/shared/ui/widgets/reader_font_card.dart';

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [AppTokens.light, AppTokens.dark]) {
      testWidgets('reader cards at $width, dark=${tokens.isDark}',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        String? language;
        String? selected;
        double? size;
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(
            brightness: tokens.isDark ? Brightness.dark : Brightness.light,
            extensions: [tokens],
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: StatefulBuilder(
                builder: (context, setState) => OnboardingReaderFontsStep(
                  selectedLanguages: const {'en', 'ta'},
                  selectedFontsByLanguage: {
                    if (language != null) language!: selected!
                  },
                  fontSize: size ?? 18,
                  languageNames: 'English, Tamil',
                  onSelectFont: (lang, font) => setState(() {
                    language = lang;
                    selected = font;
                  }),
                  onFontSizeChanged: (value) => setState(() => size = value),
                ),
              ),
            ),
          ),
        ));
        expect(tester.takeException(), isNull);
        final cards = find.byType(ReaderFontCard);
        expect(cards, findsWidgets);
        final first = tester.widget<ReaderFontCard>(cards.first);
        final second = tester.widget<ReaderFontCard>(cards.at(1));
        await tester.ensureVisible(cards.at(1));
        await tester.tap(cards.at(1));
        await tester.pump();
        expect(language, 'en');
        expect(selected, second.font.id);
        expect(tester.widget<ReaderFontCard>(cards.at(1)).selected, isTrue);
        expect(first.sample, isNotEmpty);
        await tester.ensureVisible(find.text('A+'));
        await tester.tap(find.text('A+'));
        await tester.pump();
        expect(size, 19);
        expect(tester.takeException(), isNull);
      });
    }
  }
}

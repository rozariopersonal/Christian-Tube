import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/ui/widgets/font_browser_view.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [
      AppTokens.light,
      AppTokens.dark,
      AppTokens.dark.copyWith(
          background: AppTokens.dark.scrim, surface: AppTokens.dark.scrim),
    ]) {
      testWidgets(
          'Font browser fits $width with background ${tokens.background}',
          (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(width, 800);
        addTearDown(tester.view.resetDevicePixelRatio);
        addTearDown(tester.view.resetPhysicalSize);
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(
            brightness: tokens.isDark ? Brightness.dark : Brightness.light,
            extensions: [tokens],
          ),
          home: MediaQuery(
            data: MediaQueryData(
                size: Size(width, 800),
                textScaler: const TextScaler.linear(1.5)),
            child: Scaffold(
                body: FontBrowserView(
              appearance: ReaderAppearance(),
              selectedLanguages: const ['en', 'ta', 'ml'],
              onBack: () {},
              isReady: (_) => false,
              ensureFont: (id, language) async => true,
            )),
          ),
        ));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Serif'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await Scrollable.ensureVisible(tester.element(find.text('Tamil')),
            alignment: 0.5);
        await tester.pump();
        await tester.tap(find.text('Tamil'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      });
    }
  }
}

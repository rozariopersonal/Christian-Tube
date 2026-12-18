import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/profile/widgets/profile_settings_links.dart';

void main() {
  testWidgets(
      'subtitles fit on one line with full semantics across sizes and themes',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final theme = ThemeService();
    final semantics = tester.ensureSemantics();
    for (final mode in ['light', 'dark', 'amoled']) {
      await theme.setAmoled(mode == 'amoled');
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1;
        await tester.pumpWidget(MaterialApp(
          theme: mode == 'light' ? theme.lightTheme : theme.darkTheme,
          home: MediaQuery(
            data: MediaQueryData(
                size: Size(width, 800), textScaler: const TextScaler.linear(2)),
            child: Scaffold(
                body: ProfileLinkTile(
              icon: Icons.language,
              title: 'Language',
              subtitle: 'Readable content languages',
              onTap: () {},
            )),
          ),
        ));
        await tester.pumpAndSettle();
        final subtitle = find.text('Readable content languages');
        expect(subtitle, findsOneWidget);
        final text = tester.widget<Text>(subtitle);
        expect(text.maxLines, 1);
        expect(text.softWrap, false);
        expect(text.overflow, TextOverflow.visible);
        // Extreme text scales may scroll, but retain readable text.
        expect(text.textScaler, TextScaler.noScaling);
        expect(text.style!.fontSize!, greaterThanOrEqualTo(13));
        expect(text.style!.fontSize!, greaterThanOrEqualTo(22.4));
        expect(find.bySemanticsLabel(RegExp('Readable content languages')),
            findsWidgets);
        expect(tester.takeException(), isNull);
      }
    }
    semantics.dispose();
    tester.view.reset();
    await tester.pumpWidget(const SizedBox.shrink());
    theme.dispose();
  });
}

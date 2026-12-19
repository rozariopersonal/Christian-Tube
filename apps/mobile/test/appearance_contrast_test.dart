import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/color_utils.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_theme_step.dart';
import 'package:mobile/features/profile/widgets/settings_appearance_tab.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test(
    'all theme outlines and swatch checks contrast with their backgrounds',
    () {
      for (final tokens in [AppTokens.light, AppTokens.dark]) {
        for (final theme in AppColorTheme.values) {
          final color = theme == AppColorTheme.youtubeBlack && tokens.isDark
              ? tokens.onSurface
              : theme.color;
          final outline = accessibleSelectionOutline(
            color,
            surface: tokens.surface,
            foreground: tokens.onSurface,
          );
          final tint = Color.alphaBlend(
            color.withValues(alpha: 0.12),
            tokens.surface,
          );
          expect(
            colorContrastRatio(outline, tokens.surface),
            greaterThanOrEqualTo(3),
          );
          expect(colorContrastRatio(outline, tint), greaterThanOrEqualTo(3));
          final check = contrastingForeground(
            theme.color,
            tokens.scrim,
            tokens.onScrim,
          );
          expect(
            colorContrastRatio(check, theme.color),
            greaterThanOrEqualTo(4.5),
          );
        }
      }
    },
  );

  testWidgets('onboarding and Appearance share selectable theme lists',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final service = ThemeService();
    var mode = 'dark';
    var accent = AppColorTheme.amber;
    await tester.pumpWidget(MaterialApp(
      theme: service.darkTheme,
      home: StatefulBuilder(
          builder: (context, setState) => Scaffold(
                body: SingleChildScrollView(
                    child: OnboardingThemeStep(
                  themeMode: mode,
                  accentColor: accent,
                  defaultPage: 'feed',
                  onThemeModeChanged: (v) => setState(() => mode = v),
                  onAccentChanged: (v) => setState(() => accent = v),
                  onDefaultPageChanged: (_) {},
                )),
              )),
    ));
    final dark = find.widgetWithText(ListTile, 'Dark');
    expect(dark, findsOneWidget);
    expect(tester.widget<ListTile>(dark).trailing, isNotNull);
    await tester.tap(find.widgetWithText(ListTile, 'AMOLED'));
    await tester.pumpAndSettle();
    expect(mode, 'amoled');
    await tester.ensureVisible(find.widgetWithText(ListTile, 'Warm Amber'));
    await tester.tap(find.widgetWithText(ListTile, 'Warm Amber'));
    expect(accent, AppColorTheme.amber);
    await tester.pumpWidget(MaterialApp(
      theme: service.lightTheme,
      home: Scaffold(body: SettingsAppearanceTab(themeService: service)),
    ));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ListTile, 'System Default'), findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(ListTile, 'Warm Amber'));
    tester.widget<ListTile>(find.widgetWithText(ListTile, 'Warm Amber')).onTap!();
    await tester.pumpAndSettle();
    expect(service.colorTheme, AppColorTheme.amber);
    await tester.pumpWidget(const SizedBox());
    service.dispose();
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/color_utils.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_theme_step.dart';
import 'package:mobile/features/profile/widgets/settings_appearance_tab.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('all theme outlines and swatch checks contrast with their backgrounds',
      () {
    for (final tokens in [AppTokens.light, AppTokens.dark]) {
      for (final theme in AppColorTheme.values) {
        final color = theme == AppColorTheme.youtubeBlack && tokens.isDark
            ? tokens.onSurface
            : theme.color;
        final outline = accessibleSelectionOutline(color,
            surface: tokens.surface, foreground: tokens.onSurface);
        final tint =
            Color.alphaBlend(color.withValues(alpha: 0.12), tokens.surface);
        expect(colorContrastRatio(outline, tokens.surface),
            greaterThanOrEqualTo(3));
        expect(colorContrastRatio(outline, tint), greaterThanOrEqualTo(3));
        final check =
            contrastingForeground(theme.color, tokens.scrim, tokens.onScrim);
        expect(
            colorContrastRatio(check, theme.color), greaterThanOrEqualTo(4.5));
      }
    }
  });

  testWidgets('selected onboarding swatch uses its own contrast in dark mode',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final service = ThemeService();
    await service.setColorTheme(AppColorTheme.youtubeBlack);
    await tester.pumpWidget(MaterialApp(
      theme: service.darkTheme,
      home: Scaffold(
          body: SingleChildScrollView(
              child: OnboardingThemeStep(
        themeMode: 'dark',
        accentColor: AppColorTheme.youtubeBlack,
        defaultPage: 'feed',
        onThemeModeChanged: (_) {},
        onAccentChanged: (_) {},
        onDefaultPageChanged: (_) {},
      ))),
    ));
    final swatch = find.byTooltip('YouTube Black');
    final check =
        find.descendant(of: swatch, matching: find.byIcon(Icons.check_rounded));
    expect(
        tester.widget<Icon>(check).color!.computeLuminance(), greaterThan(0.9));
    await tester.pumpWidget(const SizedBox());
    service.dispose();
  });

  testWidgets('selected amber pill keeps a contrasting outline and tint',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final service = ThemeService();
    await service.setColorTheme(AppColorTheme.amber);
    await tester.pumpWidget(MaterialApp(
        theme: service.lightTheme,
        home: Scaffold(body: SettingsAppearanceTab(themeService: service))));
    await tester.pumpAndSettle();
    final chip = tester
        .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Warm Amber'));
    expect(chip.selected, isTrue);
    final surface = service.lightTheme.extension<AppTokens>()!.surface;
    expect(
        colorContrastRatio(chip.side!.color, surface), greaterThanOrEqualTo(3));
    expect(colorContrastRatio(chip.side!.color, chip.selectedColor!),
        greaterThanOrEqualTo(3));
    expect(chip.selectedColor, isNot(AppColorTheme.amber.color));
    await tester.pumpWidget(const SizedBox());
    service.dispose();
  });
}

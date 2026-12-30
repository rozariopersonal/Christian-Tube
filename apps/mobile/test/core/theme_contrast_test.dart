import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:mobile/core/color_utils.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/theme/highlight_palette.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('solid fills select contrasting foregrounds', () {
    expect(contrastColor(Colors.white), Colors.black);
    expect(contrastColor(Colors.black), Colors.white);
  });

  test('all accent themes keep readable text and fills in every mode', () {
    for (final accent in AppColorTheme.values) {
      final light = AppTokens.light.copyWith(accent: accent.color);
      final dark = AppTokens.dark.copyWith(
        accent: accent == AppColorTheme.youtubeBlack
            ? AppTokens.dark.onSurface
            : accent.color,
      );
      final amoled = dark.copyWith(
        background: const Color(0xFF000000),
        surface: const Color(0xFF0A0A0A),
        surfaceVariant: const Color(0xFF141414),
      );
      for (final tokens in [light, dark, amoled]) {
        for (final surface in [
          tokens.background,
          tokens.surface,
          tokens.surfaceVariant,
        ]) {
          expect(colorContrastRatio(tokens.accentText, surface),
              greaterThanOrEqualTo(4.5),
              reason: accent.name);
        }
        expect(colorContrastRatio(tokens.onAccent, tokens.accent),
            greaterThanOrEqualTo(4.5));
        expect(
          colorContrastRatio(
            AppTokens.foregroundOn(tokens.accentText),
            tokens.accentText,
          ),
          greaterThanOrEqualTo(4.5),
        );
      }
    }
  });

  test('interface themes do not change persisted highlight indices', () {
    expect(HighlightPalette.colors.length, 28);
    expect(HighlightPalette.names.length, 28);
    expect(HighlightPalette.colorFor(14), AppColorTheme.blue.color);
    expect(HighlightPalette.colorFor(20), AppColorTheme.teal.color);
  });

  test('light/dark token defaults and Dimens.radiusPill match spec', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    GoogleFonts.config.allowRuntimeFetching = false;

    final service = ThemeService();
    await Future<void>.delayed(Duration.zero);

    final darkTokens = service.darkTheme.extension<AppTokens>()!;
    expect(darkTokens.surfaceVariant, const Color(0xFF162032));
    expect(AppTokens.light.surfaceElevated, Colors.white);
    expect(AppDimens.radiusPill, 9999);
    expect(AppColorTheme.values.length, 13);
  });
}

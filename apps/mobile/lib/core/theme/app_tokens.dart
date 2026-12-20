import 'package:flutter/material.dart';

/// Design tokens for the app.
///
/// All UI colors must be read through [AppTokens] (via `context.tokens`) or
/// `Theme.of(context).colorScheme`. Never hardcode raw `Colors.*` or hex
/// values in `lib/` — doing so breaks dark/light/AMOLED and accent theming.
@immutable
class AppTokens extends ThemeExtension<AppTokens> {
  /// Chooses the higher contrast of black and white for a solid fill.
  static Color foregroundOn(Color fill) =>
      fill.computeLuminance() > 0.179 ? Colors.black : Colors.white;

  Color get onAccent => foregroundOn(accent);

  /// Accent ink adjusted for readability on the app's surfaces.
  Color get accentText {
    final surfaceInk = Color.alphaBlend(onSurface, surface);
    double contrast(Color a, Color b) {
      final x = a.computeLuminance();
      final y = b.computeLuminance();
      return x > y ? (x + 0.05) / (y + 0.05) : (y + 0.05) / (x + 0.05);
    }

    for (var step = 0; step <= 20; step++) {
      final ink = Color.lerp(accent, surfaceInk, step / 20)!;
      if (contrast(ink, surface) >= 4.5 &&
          contrast(ink, background) >= 4.5 &&
          contrast(ink, surfaceVariant) >= 4.5) {
        return ink;
      }
    }
    return surfaceInk;
  }
  /// Scaffold / window background.
  final Color background;

  /// Cards and elevated surfaces.
  final Color surface;

  /// Subtle, muted fills (replaces `grey.shade100` / `grey.shade900`).
  final Color surfaceVariant;

  /// Slightly raised surface (replaces `grey.shade50` / near-`surface` fills).
  final Color surfaceElevated;

  /// Hairline borders between/around surfaces.
  final Color surfaceBorder;

  /// Primary text on surfaces.
  final Color onSurface;

  /// Secondary / muted text (replaces `grey.shade500`).
  final Color onSurfaceMuted;

  /// Disabled text.
  final Color onSurfaceDisabled;

  /// App accent color (secondary brand color).
  final Color accent;

  /// Fixed semantic color for the Favourite toggle & heart indicators.
  final Color favourite;

  /// Fixed semantic color for the Watch Later toggle & clock indicators.
  final Color watchLater;
  final Color success;

  /// Dark scrim used over media / immersive surfaces.
  final Color scrim;

  /// Primary foreground for content displayed on an immersive [scrim].
  final Color onScrim;

  /// Secondary foreground for content displayed on an immersive [scrim].
  final Color onScrimMuted;

  /// Whether this token set represents a dark theme.
  final bool isDark;

  const AppTokens({
    required this.background,
    required this.surface,
    required this.surfaceVariant,
    required this.surfaceElevated,
    required this.surfaceBorder,
    required this.onSurface,
    required this.onSurfaceMuted,
    required this.onSurfaceDisabled,
    required this.accent,
    this.favourite = const Color(0xFFE11D48),
    this.watchLater = const Color(0xFFD97706),
    this.success = const Color(0xFF15803D),
    required this.scrim,
    required this.onScrim,
    required this.onScrimMuted,
    required this.isDark,
  });

  static const AppTokens light = AppTokens(
    background: Color(0xFFF8FAFC),
    surface: Colors.white,
    surfaceVariant: Color(0xFFF1F5F9),
    surfaceElevated: Color(0xFFF8FAFC),
    surfaceBorder: Colors.black12,
    onSurface: Colors.black87,
    onSurfaceMuted: Colors.black54,
    onSurfaceDisabled: Colors.black38,
    accent: Color(0xFF3B82F6),
    favourite: Color(0xFFE11D48),
    watchLater: Color(0xFFD97706),
    scrim: Colors.black,
    onScrim: Colors.white,
    onScrimMuted: Colors.white70,
    isDark: false,
  );

  static const AppTokens dark = AppTokens(
    success: Color(0xFF4ADE80),
    background: Color(0xFF0F172A),
    surface: Color(0xFF1E293B),
    surfaceVariant: Color(0xFF1E293B),
    surfaceElevated: Color(0xFF283548),
    surfaceBorder: Colors.white12,
    onSurface: Colors.white,
    onSurfaceMuted: Colors.white60,
    onSurfaceDisabled: Colors.white38,
    accent: Color(0xFF3B82F6),
    favourite: Color(0xFFF43F5E),
    watchLater: Color(0xFFF59E0B),
    scrim: Colors.black,
    onScrim: Colors.white,
    onScrimMuted: Colors.white70,
    isDark: true,
  );

  @override
  AppTokens copyWith({
    Color? background,
    Color? surface,
    Color? surfaceVariant,
    Color? surfaceElevated,
    Color? surfaceBorder,
    Color? onSurface,
    Color? onSurfaceMuted,
    Color? onSurfaceDisabled,
    Color? accent,
    Color? favourite,
    Color? watchLater,
    Color? success,
    Color? scrim,
    Color? onScrim,
    Color? onScrimMuted,
    bool? isDark,
  }) {
    return AppTokens(
      background: background ?? this.background,
      surface: surface ?? this.surface,
      surfaceVariant: surfaceVariant ?? this.surfaceVariant,
      surfaceElevated: surfaceElevated ?? this.surfaceElevated,
      surfaceBorder: surfaceBorder ?? this.surfaceBorder,
      onSurface: onSurface ?? this.onSurface,
      onSurfaceMuted: onSurfaceMuted ?? this.onSurfaceMuted,
      onSurfaceDisabled: onSurfaceDisabled ?? this.onSurfaceDisabled,
      accent: accent ?? this.accent,
      favourite: favourite ?? this.favourite,
      watchLater: watchLater ?? this.watchLater,
      success: success ?? this.success,
      scrim: scrim ?? this.scrim,
      onScrim: onScrim ?? this.onScrim,
      onScrimMuted: onScrimMuted ?? this.onScrimMuted,
      isDark: isDark ?? this.isDark,
    );
  }

  @override
  AppTokens lerp(ThemeExtension<AppTokens>? other, double t) {
    if (other is! AppTokens) return this;
    return AppTokens(
      background: Color.lerp(background, other.background, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceVariant: Color.lerp(surfaceVariant, other.surfaceVariant, t)!,
      surfaceElevated: Color.lerp(surfaceElevated, other.surfaceElevated, t)!,
      surfaceBorder: Color.lerp(surfaceBorder, other.surfaceBorder, t)!,
      onSurface: Color.lerp(onSurface, other.onSurface, t)!,
      onSurfaceMuted: Color.lerp(onSurfaceMuted, other.onSurfaceMuted, t)!,
      onSurfaceDisabled: Color.lerp(onSurfaceDisabled, other.onSurfaceDisabled, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      favourite: Color.lerp(favourite, other.favourite, t)!,
      watchLater: Color.lerp(watchLater, other.watchLater, t)!,
      success: Color.lerp(success, other.success, t)!,
      scrim: Color.lerp(scrim, other.scrim, t)!,
      onScrim: Color.lerp(onScrim, other.onScrim, t)!,
      onScrimMuted: Color.lerp(onScrimMuted, other.onScrimMuted, t)!,
      isDark: other.isDark,
    );
  }
}

/// Convenient theme accessors.
extension AppTokensX on BuildContext {
  AppTokens get tokens {
    final t = Theme.of(this).extension<AppTokens>();
    if (t != null) return t;
    return Theme.of(this).brightness == Brightness.dark ? AppTokens.dark : AppTokens.light;
  }

  bool get isDark => tokens.isDark;

  /// Primary brand color (accent seed) from the active scheme.
  Color get primary => Theme.of(this).colorScheme.primary;

  /// Secondary brand accent color.
  Color get accent => tokens.accent;
}

/// Fixed promotional flyer palette for shareable app posters.
///
/// Centralized here so exported promotional graphics maintain a consistent
/// crimson-and-gold brand identity across light, dark, and AMOLED themes
/// without embedding raw color literals in feature widgets.
@immutable
class PromoPosterPalette {
  const PromoPosterPalette._();

  static const Color bannerTop = Color(0xFF4A050C);
  static const Color bannerBottom = Color(0xFF8B1018);
  static const Color gold = Color(0xFFF0C35A);
  static const Color goldInk = Color(0xFF3B2A00);
  static const Color cream = Color(0xFFFFF4D1);
  static const Color roseLight = Color(0xFFFFE3DD);
  static const Color roseMuted = Color(0xFFF2BDB4);
  static const Color qrSurface = Colors.white;
  static const Color qrForeground = Colors.black;
  static const Color cardOverlay = Color(0x38000000);
  static const Color cardBorder = Color(0x59F0C35A);
}

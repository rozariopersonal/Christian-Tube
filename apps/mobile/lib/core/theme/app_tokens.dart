import 'package:flutter/material.dart';

/// Design tokens for the app.
///
/// All UI colors must be read through [AppTokens] (via `context.tokens`) or
/// `Theme.of(context).colorScheme`. Never hardcode raw `Colors.*` or hex
/// values in `lib/` — doing so breaks dark/light/AMOLED and accent theming.
@immutable
class AppTokens extends ThemeExtension<AppTokens> {
  /// Chooses the higher contrast of black (`#000000`) and white for a solid fill.
  /// Pure black is required so every accent (including `purple` `#8B5CF6`) stays >= 4.5:1.
  static Color foregroundOn(Color fill) =>
      fill.computeLuminance() > 0.179 ? Colors.black : Colors.white;

  /// Contrasting foreground for raw [accent] fills. For primary filled surfaces
  /// using [accentText], use `foregroundOn(accentText)` or `colorScheme.onPrimary`.
  Color get onAccent => foregroundOn(accent);

  /// 14% translucent accent tint matching Web `--accent-soft`.
  Color get accentSoft => accent.withValues(alpha: 0.14);

  /// Accent ink adjusted for readability on the app's surfaces and 14% accent-soft fills.
  Color get accentText {
    final surfaceInk = Color.alphaBlend(onSurface, surface);
    double contrast(Color a, Color b) {
      final x = a.computeLuminance();
      final y = b.computeLuminance();
      return x > y ? (x + 0.05) / (y + 0.05) : (y + 0.05) / (x + 0.05);
    }

    final checkSurfaces = [
      surface,
      background,
      surfaceVariant,
      surfaceElevated,
      Color.lerp(surface, accent, 0.14)!,
      Color.lerp(background, accent, 0.14)!,
      Color.lerp(surfaceVariant, accent, 0.14)!,
      Color.lerp(surfaceElevated, accent, 0.14)!,
    ];

    for (var step = 0; step <= 20; step++) {
      final ink = Color.lerp(accent, surfaceInk, step / 20)!;
      if (checkSurfaces.every((s) => contrast(ink, s) >= 4.5)) {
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

  /// Stronger border for inputs, outlined buttons, and drag handles.
  final Color surfaceBorderStrong;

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
  final Color error;
  final Color warning;
  final Color info;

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
    this.surfaceBorderStrong = const Color(0x3D0F172A),
    required this.onSurface,
    required this.onSurfaceMuted,
    required this.onSurfaceDisabled,
    required this.accent,
    this.favourite = const Color(0xFFE11D48),
    this.watchLater = const Color(0xFFD97706),
    this.success = const Color(0xFF15803D),
    this.error = const Color(0xFFDC2626),
    this.warning = const Color(0xFFD97706),
    this.info = const Color(0xFF2563EB),
    required this.scrim,
    required this.onScrim,
    required this.onScrimMuted,
    required this.isDark,
  });

  static const AppTokens light = AppTokens(
    background: Color(0xFFF8FAFC),
    surface: Colors.white,
    surfaceVariant: Color(0xFFF1F5F9),
    surfaceElevated: Colors.white,
    surfaceBorder: Color(0x1F0F172A),
    surfaceBorderStrong: Color(0x3D0F172A),
    onSurface: Color(0xE60F172A),
    onSurfaceMuted: Color(0x990F172A),
    onSurfaceDisabled: Color(0x610F172A),
    accent: Color(0xFF3B82F6),
    favourite: Color(0xFFE11D48),
    watchLater: Color(0xFFD97706),
    success: Color(0xFF15803D),
    error: Color(0xFFDC2626),
    warning: Color(0xFFD97706),
    info: Color(0xFF2563EB),
    scrim: Colors.black,
    onScrim: Colors.white,
    onScrimMuted: Colors.white70,
    isDark: false,
  );

  static const AppTokens dark = AppTokens(
    success: Color(0xFF4ADE80),
    error: Color(0xFFF87171),
    warning: Color(0xFFFBBF24),
    info: Color(0xFF60A5FA),
    background: Color(0xFF0F172A),
    surface: Color(0xFF1E293B),
    surfaceVariant: Color(0xFF162032),
    surfaceElevated: Color(0xFF283548),
    surfaceBorder: Colors.white12,
    surfaceBorderStrong: Color(0x3DFFFFFF),
    onSurface: Color(0xFFF8FAFC),
    onSurfaceMuted: Color(0xADF8FAFC),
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
    Color? surfaceBorderStrong,
    Color? onSurface,
    Color? onSurfaceMuted,
    Color? onSurfaceDisabled,
    Color? accent,
    Color? favourite,
    Color? watchLater,
    Color? success,
    Color? error,
    Color? warning,
    Color? info,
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
      surfaceBorderStrong: surfaceBorderStrong ?? this.surfaceBorderStrong,
      onSurface: onSurface ?? this.onSurface,
      onSurfaceMuted: onSurfaceMuted ?? this.onSurfaceMuted,
      onSurfaceDisabled: onSurfaceDisabled ?? this.onSurfaceDisabled,
      accent: accent ?? this.accent,
      favourite: favourite ?? this.favourite,
      watchLater: watchLater ?? this.watchLater,
      success: success ?? this.success,
      error: error ?? this.error,
      warning: warning ?? this.warning,
      info: info ?? this.info,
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
      surfaceBorderStrong:
          Color.lerp(surfaceBorderStrong, other.surfaceBorderStrong, t)!,
      onSurface: Color.lerp(onSurface, other.onSurface, t)!,
      onSurfaceMuted: Color.lerp(onSurfaceMuted, other.onSurfaceMuted, t)!,
      onSurfaceDisabled: Color.lerp(onSurfaceDisabled, other.onSurfaceDisabled, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      favourite: Color.lerp(favourite, other.favourite, t)!,
      watchLater: Color.lerp(watchLater, other.watchLater, t)!,
      success: Color.lerp(success, other.success, t)!,
      error: Color.lerp(error, other.error, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      info: Color.lerp(info, other.info, t)!,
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

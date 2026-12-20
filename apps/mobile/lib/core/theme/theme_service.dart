import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../analytics/analytics_service.dart';
import 'app_tokens.dart';

enum AppColorTheme {
  blue(name: 'Sapphire Blue', color: Color(0xFF3B82F6)),
  red(name: 'Royal Crimson', color: Color(0xFFDC2626)),
  green(name: 'Emerald Green', color: Color(0xFF10B981)),
  purple(name: 'Violet Purple', color: Color(0xFF8B5CF6)),
  amber(name: 'Warm Amber', color: Color(0xFFF59E0B)),
  pink(name: 'Rose Pink', color: Color(0xFFEC4899)),
  teal(name: 'Cyan Teal', color: Color(0xFF06B6D4)),
  youtubeBlack(name: 'YouTube Black', color: Color(0xFF000000)),
  midnightBlue(name: 'Midnight Blue', color: Color(0xFF1E40AF)),
  forestGreen(name: 'Forest Green', color: Color(0xFF166534)),
  deepTeal(name: 'Deep Teal', color: Color(0xFF115E59)),
  plum(name: 'Deep Plum', color: Color(0xFF6B21A8)),
  burgundy(name: 'Burgundy', color: Color(0xFF9F1239));

  final String name;
  String get id => toString().split('.').last;
  final Color color;
  const AppColorTheme({required this.name, required this.color});
}

class ThemeService extends ChangeNotifier {
  static const String _themePrefKey = 'theme_mode_preference';
  static const String _colorThemeKey = 'theme_color_preference';
  static const String _fontFamilyKey = 'theme_font_family';
  static const String _amoledKey = 'theme_amoled_mode';

  ThemeMode _themeMode = ThemeMode.system;
  AppColorTheme _colorTheme = AppColorTheme.blue;
  String _fontFamily = 'Inter';
  bool _isAmoled = false;

  ThemeMode get themeMode => _themeMode;
  bool get isDarkMode => _themeMode == ThemeMode.dark;
  AppColorTheme get colorTheme => _colorTheme;
  String get fontFamily => _fontFamily;
  bool get isAmoled => _isAmoled;

  // Black needs a light foreground accent on dark surfaces. The swatch
  // retains its original color in the picker.
  Color _accentFor(AppTokens tokens) => _colorTheme == AppColorTheme.youtubeBlack && tokens.isDark
      ? tokens.onSurface
      : _colorTheme.color;

  ThemeService() {
    _loadPreferences();
  }

  Future<void> _loadPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    
    // Theme Mode
    final savedMode = prefs.getString(_themePrefKey);
    if (savedMode == 'dark') {
      _themeMode = ThemeMode.dark;
    } else if (savedMode == 'light') {
      _themeMode = ThemeMode.light;
    } else {
      _themeMode = ThemeMode.system;
    }

    // Color Theme
    final savedColor = prefs.getString(_colorThemeKey);
    if (savedColor != null) {
      _colorTheme = AppColorTheme.values.firstWhere(
        (c) => c.id == savedColor || c.name == savedColor || c.toString() == savedColor,
        orElse: () => AppColorTheme.blue,
      );
    }

    // Font Family
    _fontFamily = prefs.getString(_fontFamilyKey) ?? 'Inter';

    // AMOLED Mode
    _isAmoled = prefs.getBool(_amoledKey) ?? false;

    notifyListeners();
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    final prev = _themeMode.name;
    _themeMode = mode;
    AnalyticsService.instance.trackSettingChange('themeMode', prev, mode.name);
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    if (mode == ThemeMode.dark) {
      await prefs.setString(_themePrefKey, 'dark');
    } else if (mode == ThemeMode.light) {
      await prefs.setString(_themePrefKey, 'light');
    } else {
      await prefs.setString(_themePrefKey, 'system');
    }
  }

  Future<void> setColorTheme(AppColorTheme theme) async {
    final prev = _colorTheme.id;
    _colorTheme = theme;
    AnalyticsService.instance.trackSettingChange('accentColor', prev, theme.id);
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_colorThemeKey, theme.id);
  }

  Future<void> setFontFamily(String font) async {
    final prev = _fontFamily;
    _fontFamily = font;
    AnalyticsService.instance.trackSettingChange('appFont', prev, font);
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_fontFamilyKey, font);
  }

  Future<void> setAmoled(bool enabled) async {
    final prev = _isAmoled;
    _isAmoled = enabled;
    AnalyticsService.instance.trackSettingChange('isAmoled', prev, enabled);
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_amoledKey, enabled);
  }

  TextTheme _getTextTheme(TextTheme base) {
    switch (_fontFamily) {
      case 'Outfit':
        return GoogleFonts.outfitTextTheme(base);
      case 'Roboto':
        return GoogleFonts.robotoTextTheme(base);
      case 'Poppins':
        return GoogleFonts.poppinsTextTheme(base);
      case 'Nunito':
        return GoogleFonts.nunitoTextTheme(base);
      case 'Playfair Display':
        return GoogleFonts.playfairDisplayTextTheme(base);
      case 'Inter':
      default:
        return GoogleFonts.interTextTheme(base);
    }
  }

  ThemeData get lightTheme {
    final primaryColor = _accentFor(AppTokens.light);

    final AppTokens tokens = AppTokens.light.copyWith(accent: primaryColor);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primaryColor,
        brightness: Brightness.light,
        primary: tokens.accentText,
        onPrimary: AppTokens.foregroundOn(tokens.accentText),
        surface: tokens.surface,
      ),
      scaffoldBackgroundColor: tokens.background,
      extensions: [tokens],
      cardTheme: CardThemeData(
        color: tokens.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: tokens.surfaceBorder),
        ),
      ),
      textTheme: _getTextTheme(ThemeData.light().textTheme),
      appBarTheme: AppBarTheme(
        backgroundColor: tokens.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        iconTheme: IconThemeData(color: tokens.onSurface),
        titleTextStyle: TextStyle(
          color: tokens.onSurface,
          fontSize: 18,
          fontWeight: FontWeight.w600,
        ),
      ),
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: tokens.surface,
        selectedItemColor: tokens.accentText,
        unselectedItemColor: tokens.onSurfaceMuted,
        type: BottomNavigationBarType.fixed,
        elevation: 8,
      ),
    );
  }

  ThemeData get darkTheme {
    final primaryColor = _accentFor(AppTokens.dark);
    final bgColor = _isAmoled ? Colors.black : const Color(0xFF0F172A);
    final cardColor = _isAmoled ? const Color(0xFF0A0A0A) : const Color(0xFF1E293B);

    final AppTokens tokens = AppTokens.dark.copyWith(
      background: bgColor,
      surface: cardColor,
      surfaceVariant: _isAmoled ? const Color(0xFF141414) : const Color(0xFF1E293B),
      surfaceElevated: _isAmoled ? const Color(0xFF1C1C1C) : const Color(0xFF283548),
      surfaceBorder: _isAmoled ? const Color(0x24FFFFFF) : null,
      accent: primaryColor,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primaryColor,
        brightness: Brightness.dark,
        primary: tokens.accentText,
        onPrimary: AppTokens.foregroundOn(tokens.accentText),
        surface: cardColor,
      ),
      scaffoldBackgroundColor: bgColor,
      extensions: [tokens],
      cardTheme: CardThemeData(
        color: cardColor,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: tokens.surfaceBorder),
        ),
      ),
      textTheme: _getTextTheme(ThemeData.dark().textTheme),
      appBarTheme: AppBarTheme(
        backgroundColor: bgColor,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        iconTheme: IconThemeData(color: tokens.onSurface),
        titleTextStyle: TextStyle(
          color: tokens.onSurface,
          fontSize: 18,
          fontWeight: FontWeight.w600,
        ),
      ),
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: bgColor,
        selectedItemColor: tokens.accentText,
        unselectedItemColor: tokens.onSurfaceMuted,
        type: BottomNavigationBarType.fixed,
        elevation: 8,
      ),
    );
  }
}

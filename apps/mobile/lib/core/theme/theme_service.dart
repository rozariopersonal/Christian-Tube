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

  String? _resolvedFontFamily() {
    switch (_fontFamily) {
      case 'Outfit':
        return GoogleFonts.outfit().fontFamily;
      case 'Roboto':
        return GoogleFonts.roboto().fontFamily;
      case 'Poppins':
        return GoogleFonts.poppins().fontFamily;
      case 'Nunito':
        return GoogleFonts.nunito().fontFamily;
      case 'Playfair Display':
        return GoogleFonts.playfairDisplay().fontFamily;
      case 'Inter':
      default:
        return GoogleFonts.inter().fontFamily;
    }
  }

  ThemeData _buildTheme({
    required Brightness brightness,
    required Color primaryColor,
    required AppTokens tokens,
    required Color navBackground,
    required TextTheme baseTextTheme,
  }) {
    final accentText = tokens.accentText;
    final onAccent = AppTokens.foregroundOn(accentText);
    final resolvedFont = _resolvedFontFamily();
    const pillShape = StadiumBorder();
    final dialogShape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(24),
      side: BorderSide(color: tokens.surfaceBorder),
    );
    final outlineBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(8),
      borderSide: BorderSide(color: tokens.surfaceBorderStrong),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primaryColor,
        brightness: brightness,
        primary: accentText,
        onPrimary: onAccent,
        surface: tokens.surface,
        error: tokens.error,
        onError: AppTokens.foregroundOn(tokens.error),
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
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: accentText,
          foregroundColor: onAccent,
          minimumSize: const Size(0, 40),
          shape: pillShape,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size(0, 40),
          shape: pillShape,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: tokens.onSurface,
          minimumSize: const Size(0, 40),
          side: BorderSide(color: tokens.surfaceBorderStrong),
          shape: pillShape,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: accentText,
          minimumSize: const Size(0, 40),
          shape: pillShape,
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: accentText,
        foregroundColor: onAccent,
        elevation: 2,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: tokens.surfaceVariant,
        selectedColor: accentText,
        checkmarkColor: onAccent,
        side: BorderSide(color: tokens.surfaceBorder),
        shape: pillShape,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: tokens.surface,
        elevation: 0,
        shape: dialogShape,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: tokens.surface,
        elevation: 0,
        constraints: const BoxConstraints(maxWidth: 640),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        dragHandleSize: const Size(32, 4),
        dragHandleColor: tokens.surfaceBorderStrong,
      ),
      dividerTheme: DividerThemeData(
        color: tokens.surfaceBorder,
        thickness: 1,
        space: 1,
      ),
      listTileTheme: ListTileThemeData(
        iconColor: tokens.onSurfaceMuted,
        textColor: tokens.onSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: accentText,
        linearTrackColor: tokens.surfaceBorder,
        circularTrackColor: tokens.surfaceBorder,
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: accentText,
        inactiveTrackColor: tokens.surfaceBorder,
        thumbColor: accentText,
        overlayColor: tokens.accentSoft,
        trackHeight: 4,
        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 10),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: accentText,
        unselectedLabelColor: tokens.onSurfaceMuted,
        indicatorColor: accentText,
        dividerColor: tokens.surfaceBorder,
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          shape: const WidgetStatePropertyAll(StadiumBorder()),
          side: WidgetStatePropertyAll(
            BorderSide(color: tokens.surfaceBorderStrong),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) return tokens.accentSoft;
            return Colors.transparent;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) return accentText;
            return tokens.onSurface;
          }),
        ),
      ),
      tooltipTheme: TooltipThemeData(
        decoration: BoxDecoration(
          color: tokens.surfaceElevated,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: tokens.surfaceBorder),
        ),
        textStyle: TextStyle(
          fontFamily: resolvedFont,
          color: tokens.onSurface,
          fontSize: 12,
        ),
      ),
      drawerTheme: DrawerThemeData(
        backgroundColor: tokens.surface,
        surfaceTintColor: Colors.transparent,
      ),
      expansionTileTheme: ExpansionTileThemeData(
        iconColor: tokens.onSurfaceMuted,
        collapsedIconColor: tokens.onSurfaceMuted,
        textColor: tokens.onSurface,
        collapsedTextColor: tokens.onSurface,
        shape: const Border(),
        collapsedShape: const Border(),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          foregroundColor: tokens.onSurface,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: false,
        floatingLabelBehavior: FloatingLabelBehavior.auto,
        border: outlineBorder,
        enabledBorder: outlineBorder,
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: accentText, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: tokens.error),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: tokens.error, width: 2),
        ),
      ),
      switchTheme: SwitchThemeData(
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return accentText;
          return tokens.surfaceVariant;
        }),
        trackOutlineColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return Colors.transparent;
          return tokens.surfaceBorderStrong;
        }),
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return onAccent;
          return tokens.onSurfaceMuted;
        }),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return accentText;
          return Colors.transparent;
        }),
        checkColor: WidgetStatePropertyAll(onAccent),
        side: BorderSide(color: tokens.surfaceBorderStrong, width: 2),
      ),
      radioTheme: RadioThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return accentText;
          return tokens.surfaceBorderStrong;
        }),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: tokens.surfaceElevated,
        contentTextStyle: TextStyle(
          fontFamily: resolvedFont,
          color: tokens.onSurface,
        ),
        actionTextColor: accentText,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: tokens.surfaceBorder),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: tokens.surfaceElevated,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: tokens.surfaceBorder),
        ),
      ),
      textTheme: _getTextTheme(baseTextTheme),
      appBarTheme: AppBarTheme(
        backgroundColor: navBackground,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        iconTheme: IconThemeData(color: tokens.onSurface),
        titleTextStyle: TextStyle(
          fontFamily: resolvedFont,
          color: tokens.onSurface,
          fontSize: 18,
          fontWeight: FontWeight.w600,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 64,
        backgroundColor: tokens.surface,
        indicatorColor: tokens.accentSoft,
        indicatorShape: pillShape,
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final isSelected = states.contains(WidgetState.selected);
          return IconThemeData(
            size: 24,
            color: isSelected ? accentText : tokens.onSurfaceMuted,
          );
        }),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final isSelected = states.contains(WidgetState.selected);
          return TextStyle(
            fontFamily: resolvedFont,
            fontSize: 11,
            fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
            color: isSelected ? accentText : tokens.onSurfaceMuted,
          );
        }),
      ),
      navigationRailTheme: NavigationRailThemeData(
        backgroundColor: tokens.surface,
        minWidth: 76,
        indicatorColor: tokens.accentSoft,
        indicatorShape: pillShape,
        selectedIconTheme: IconThemeData(color: accentText),
        unselectedIconTheme: IconThemeData(color: tokens.onSurfaceMuted),
        selectedLabelTextStyle: TextStyle(
          fontFamily: resolvedFont,
          color: accentText,
          fontSize: 11,
          fontWeight: FontWeight.bold,
        ),
        unselectedLabelTextStyle: TextStyle(
          fontFamily: resolvedFont,
          color: tokens.onSurfaceMuted,
          fontSize: 11,
        ),
      ),
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: navBackground,
        selectedItemColor: accentText,
        unselectedItemColor: tokens.onSurfaceMuted,
        type: BottomNavigationBarType.fixed,
        elevation: 8,
      ),
    );
  }

  ThemeData get lightTheme {
    final primaryColor = _accentFor(AppTokens.light);
    final tokens = AppTokens.light.copyWith(
      accent: primaryColor,
      error: _colorTheme == AppColorTheme.red
          ? const Color(0xFF991B1B)
          : AppTokens.light.error,
    );
    return _buildTheme(
      brightness: Brightness.light,
      primaryColor: primaryColor,
      tokens: tokens,
      navBackground: tokens.surface,
      baseTextTheme: ThemeData.light().textTheme,
    );
  }

  ThemeData get darkTheme {
    final primaryColor = _accentFor(AppTokens.dark);
    final bgColor = _isAmoled ? Colors.black : const Color(0xFF0F172A);
    final cardColor = _isAmoled ? const Color(0xFF0A0A0A) : const Color(0xFF1E293B);

    final tokens = AppTokens.dark.copyWith(
      background: bgColor,
      surface: cardColor,
      surfaceVariant: _isAmoled ? const Color(0xFF141414) : const Color(0xFF162032),
      surfaceElevated: _isAmoled ? const Color(0xFF1C1C1C) : const Color(0xFF283548),
      surfaceBorder: _isAmoled ? const Color(0x24FFFFFF) : null,
      surfaceBorderStrong: _isAmoled ? const Color(0x42FFFFFF) : null,
      onSurface: _isAmoled ? Colors.white : null,
      onSurfaceMuted: _isAmoled ? const Color(0xADFFFFFF) : null,
      accent: primaryColor,
    );

    return _buildTheme(
      brightness: Brightness.dark,
      primaryColor: primaryColor,
      tokens: tokens,
      navBackground: bgColor,
      baseTextTheme: ThemeData.dark().textTheme,
    );
  }
}

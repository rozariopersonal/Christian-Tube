import 'package:shared_preferences/shared_preferences.dart';

/// Persists whether search is in sermon-moment mode.
class MomentModePreference {
  static const String key = 'search_moments_mode';
  const MomentModePreference();

  Future<bool> load() async {
    final p = await SharedPreferences.getInstance();
    return p.getBool(key) ?? false;
  }

  Future<void> save(bool value) async {
    final p = await SharedPreferences.getInstance();
    await p.setBool(key, value);
  }
}

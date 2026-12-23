import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/utils/app_version.dart';

/// A release can declare the oldest app version allowed to continue.
class RequiredUpdatePolicy {
  static const _cacheKey = 'required_mobile_update_v1';
  static final _marker = RegExp(
    r'<!--\s*christianapp-minimum-supported:\s*([^\s]+)\s*-->',
    caseSensitive: false,
  );

  static String? minimumFromNotes(String notes) {
    final value = _marker.firstMatch(notes)?.group(1);
    return AppVersion.parse(value) == null ? null : value;
  }

  static bool requiresUpdate({
    required String current,
    required String available,
    String? minimum,
  }) {
    final installed = AppVersion.parse(current);
    final latest = AppVersion.parse(available);
    final required = AppVersion.parse(minimum);
    return installed != null &&
        latest != null &&
        required != null &&
        installed.compareTo(required) < 0 &&
        latest.compareTo(required) >= 0;
  }

  static Future<Map<String, dynamic>?> cached(String current) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_cacheKey);
    if (raw == null) return null;
    try {
      final data = jsonDecode(raw) as Map<String, dynamic>;
      if (requiresUpdate(
        current: current,
        available: data['latestVersion'] as String? ?? '',
        minimum: data['minimumSupportedVersion'] as String?,
      )) {
        return {...data, 'mandatory': true};
      }
    } catch (_) {
      // An invalid saved policy must never prevent startup.
    }
    await prefs.remove(_cacheKey);
    return null;
  }

  static Future<void> remember(Map<String, dynamic> update) async {
    if (update['mandatory'] != true) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_cacheKey, jsonEncode(update));
  }

  static Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_cacheKey);
  }
}

import 'package:shared_preferences/shared_preferences.dart';

/// Persists the last app version for which the user saw the What's New screen.
class WhatsNewPreferences {
  static const String lastSeenVersionKey = 'last_seen_whats_new_version';

  final SharedPreferences _prefs;

  const WhatsNewPreferences(this._prefs);

  String? get lastSeenVersion => _prefs.getString(lastSeenVersionKey);

  Future<void> markSeen(String version) async {
    await _prefs.setString(lastSeenVersionKey, version.trim());
  }

  /// Returns true when [currentVersion] differs from [lastSeenVersion] and
  /// [showOnUpdate] is enabled. On fresh installs (where [lastSeenVersion] is
  /// null), callers should call [markSeen] during onboarding instead.
  bool shouldShowForUpdate({
    required String currentVersion,
    required bool showOnUpdate,
  }) {
    if (!showOnUpdate) return false;
    final seen = lastSeenVersion;
    if (seen == null || seen.isEmpty) return false;
    return seen != currentVersion.trim();
  }
}

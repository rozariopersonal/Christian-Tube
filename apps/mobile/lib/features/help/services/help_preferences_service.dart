import 'package:shared_preferences/shared_preferences.dart';

import '../models/tour_models.dart';

/// Persists guided tour completion, first-run pending flag, contextual tip
/// dismissals, and the Help Hub language override in [SharedPreferences].
class HelpPreferencesService {
  static const String _firstRunPendingKey = 'ct_tour_pending_first_run_v1';
  static const String _langOverrideKey = 'ct_help_lang_override_v1';

  final Future<SharedPreferences> Function() _prefsProvider;

  HelpPreferencesService({
    Future<SharedPreferences> Function()? prefsProvider,
  }) : _prefsProvider = prefsProvider ?? SharedPreferences.getInstance;

  static String _tourCompletedKey(TourId id) =>
      'ct_tour_completed_${id.storageKey}_v1';

  static String _tipDismissedKey(ContextualTipId id) =>
      'ct_tip_dismissed_${id.storageKey}_v1';

  Future<bool> isTourCompleted(TourId id) async {
    final prefs = await _prefsProvider();
    return prefs.getBool(_tourCompletedKey(id)) ?? false;
  }

  Future<void> setTourCompleted(TourId id, bool completed) async {
    final prefs = await _prefsProvider();
    await prefs.setBool(_tourCompletedKey(id), completed);
  }

  Future<bool> isFirstRunTourPending() async {
    final prefs = await _prefsProvider();
    return prefs.getBool(_firstRunPendingKey) ?? false;
  }

  Future<void> setFirstRunTourPending(bool pending) async {
    final prefs = await _prefsProvider();
    await prefs.setBool(_firstRunPendingKey, pending);
  }

  Future<bool> isTipDismissed(ContextualTipId id) async {
    final prefs = await _prefsProvider();
    return prefs.getBool(_tipDismissedKey(id)) ?? false;
  }

  Future<void> setTipDismissed(ContextualTipId id, bool dismissed) async {
    final prefs = await _prefsProvider();
    await prefs.setBool(_tipDismissedKey(id), dismissed);
  }

  Future<String?> getLangOverride() async {
    final prefs = await _prefsProvider();
    final value = prefs.getString(_langOverrideKey);
    if (value == null || value.trim().isEmpty) return null;
    return value;
  }

  Future<void> setLangOverride(String? langCode) async {
    final prefs = await _prefsProvider();
    final trimmed = langCode?.trim();
    if (trimmed == null || trimmed.isEmpty) {
      await prefs.remove(_langOverrideKey);
    } else {
      await prefs.setString(_langOverrideKey, trimmed);
    }
  }

  Future<Set<ContextualTipId>> loadDismissedTips() async {
    final prefs = await _prefsProvider();
    final dismissed = <ContextualTipId>{};
    for (final tip in ContextualTipId.values) {
      if (prefs.getBool(_tipDismissedKey(tip)) ?? false) {
        dismissed.add(tip);
      }
    }
    return dismissed;
  }

  /// Clears tour completion, first-run pending flag, and all tip dismissals.
  /// Preserves the help language override.
  Future<void> resetToursAndTips() async {
    final prefs = await _prefsProvider();
    for (final tour in TourId.values) {
      await prefs.remove(_tourCompletedKey(tour));
    }
    await prefs.remove(_firstRunPendingKey);
    for (final tip in ContextualTipId.values) {
      await prefs.remove(_tipDismissedKey(tip));
    }
  }
}

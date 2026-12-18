import 'package:flutter/foundation.dart';

import '../../core/services/user_preference_service.dart';
import '../ui/language_meta.dart';
import 'library_languages_controller.dart';

/// An in-memory refinement for one catalog. It never writes the shared filter
/// or Content Languages preferences, so leaving this page resets its chips.
class LibraryPageLanguages extends ChangeNotifier {
  LibraryPageLanguages(this.controller)
      : _preferences =
            identical(controller, LibraryLanguagesController.instance)
                ? UserPreferenceService.instance
                : null {
    controller.addListener(_onGlobalChanged);
    _preferences?.addListener(_onGlobalChanged);
  }

  final LibraryLanguagesController controller;
  final UserPreferenceService? _preferences;
  Set<String> _offered = {};
  final Set<String> _local = {};

  static String _code(String value) => LanguageMeta.canonicalCode(value.trim());

  LibraryLanguagesState get _global {
    final preferences = _preferences;
    final shared = controller.state;
    if (preferences == null || !preferences.hasSavedPreferences) return shared;
    final codes = preferences.preferences.languages
        .map(_code)
        .where((code) => code.isNotEmpty)
        .toSet();
    return shared.copyWith(selectedLanguages: codes);
  }

  List<String> get choices {
    final global = _global;
    if (global.isAllLanguages) return _offered.toList()..sort();
    return global.selectedLanguages.where(_offered.contains).toList();
  }

  Set<String> get localSelection => Set.unmodifiable(_local);
  bool get hasLocalSelection => _local.isNotEmpty;

  LibraryLanguagesState get effective => _local.isEmpty
      ? _global
      : _global.copyWith(selectedLanguages: Set.unmodifiable(_local));

  /// Called as part of the catalog's existing load/refresh notification.
  void setCatalogue(Iterable<String> values) {
    _offered = values
        .map(_code)
        .where((code) =>
            code != 'all' && LanguageMeta.allLanguages.containsKey(code))
        .toSet();
    _local.retainAll(choices);
  }

  void toggle(String code) {
    if (!choices.contains(code)) return;
    if (!_local.add(code)) _local.remove(code);
    notifyListeners();
  }

  void clear() {
    if (_local.isEmpty) return;
    _local.clear();
    notifyListeners();
  }

  void _onGlobalChanged() {
    _local.retainAll(choices);
    notifyListeners();
  }

  @override
  void dispose() {
    controller.removeListener(_onGlobalChanged);
    _preferences?.removeListener(_onGlobalChanged);
    super.dispose();
  }
}

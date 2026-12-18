import 'package:flutter/foundation.dart';

import '../../../core/models/user_preference.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../shared/ui/language_meta.dart';
import '../../auth/auth_service.dart';
import '../../engines/scripture/models/bible_version_meta.dart';

/// Normalizes the ISO aliases used by the Bible catalog and saved preferences.
String canonicalBibleLanguage(String raw) {
  final code = LanguageMeta.canonicalCode(raw);
  const aliases = {
    'tam': 'ta',
    'mal': 'ml',
    'tel': 'te',
    'kan': 'kn',
    'hin': 'hi',
    'eng': 'en',
    'ben': 'bn',
    'guj': 'gu',
    'mar': 'mr',
    'pan': 'pa',
    'urd': 'ur',
    'deu': 'de',
    'ger': 'de',
    'spa': 'es',
    'fra': 'fr',
    'fre': 'fr',
    'ita': 'it',
    'jpn': 'ja',
    'kor': 'ko',
  };
  return aliases[code] ?? code;
}

/// Keeps catalog order within each enabled language.
Map<String, List<BibleVersionMeta>> groupBibleVersions(
  Iterable<BibleVersionMeta> catalog,
  Iterable<String> languages,
) {
  final enabled = languages.map(canonicalBibleLanguage).toSet();
  final groups = <String, List<BibleVersionMeta>>{};
  for (final version in catalog) {
    final code = canonicalBibleLanguage(version.languageCode);
    if (enabled.contains(code)) {
      groups.putIfAbsent(code, () => []).add(version);
    }
  }
  return groups;
}

enum PreferenceSaveResult { saved, unchanged, lastLanguage, failed }

@immutable
class LanguageBibleState {
  final UserPreference preferences;
  final bool saving;
  final bool loading;
  final String query;

  const LanguageBibleState(
    this.preferences, {
    this.saving = false,
    this.loading = false,
    this.query = '',
  });

  List<LanguageMeta> get languages {
    final q = query.trim().toLowerCase();
    return LanguageMeta.supportedLanguages.values.where((language) {
      return language.code.toLowerCase() != 'all' &&
          (q.isEmpty ||
              language.englishName.toLowerCase().contains(q) ||
              language.nativeName.toLowerCase().contains(q) ||
              language.code.toLowerCase().contains(q));
    }).toList();
  }

  bool selected(String code) => preferences.languages
      .map(canonicalBibleLanguage)
      .contains(canonicalBibleLanguage(code));
}

class LanguageBibleController extends ChangeNotifier {
  final UserPreferenceService service;
  final AuthService? auth;
  late LanguageBibleState _state;
  LanguageBibleState get state => _state;
  bool _disposed = false;

  LanguageBibleController(this.service, {this.auth}) {
    _state = LanguageBibleState(service.preferences,
        loading: !service.isInitialized);
    service.addListener(_onPreferencesChanged);
  }

  void _onPreferencesChanged() {
    _state = LanguageBibleState(
      service.preferences,
      saving: state.saving,
      loading: !service.isInitialized,
      query: state.query,
    );
    notifyListeners();
  }

  void search(String query) {
    _state = LanguageBibleState(
      state.preferences,
      saving: state.saving,
      loading: !service.isInitialized,
      query: query,
    );
    notifyListeners();
  }

  Future<PreferenceSaveResult> toggleLanguage(String code) async {
    if (state.saving) return PreferenceSaveResult.unchanged;
    final languages = List<String>.of(service.preferences.languages);
    final canonical = canonicalBibleLanguage(code);
    final selected = languages.any(
      (v) => canonicalBibleLanguage(v) == canonical,
    );
    if (selected) {
      if (languages.map(canonicalBibleLanguage).toSet().length <= 1) {
        return PreferenceSaveResult.lastLanguage;
      }
      languages.removeWhere((v) => canonicalBibleLanguage(v) == canonical);
    } else {
      languages.add(canonical);
    }
    return _save(service.preferences.copyWith(languages: languages));
  }

  Future<PreferenceSaveResult> selectBible(String id) async {
    if (state.saving ||
        service.preferences.primaryBibleVersionId.toUpperCase() ==
            id.toUpperCase()) {
      return PreferenceSaveResult.unchanged;
    }
    return _save(service.preferences.copyWith(primaryBibleVersionId: id));
  }

  Future<PreferenceSaveResult> _save(UserPreference updated) async {
    _state = LanguageBibleState(
      service.preferences,
      saving: true,
      query: state.query,
    );
    notifyListeners();
    try {
      await service.savePreferences(
        updated,
        auth: auth,
        syncWithBackend: auth?.isAuthenticated ?? false,
      );
      return PreferenceSaveResult.saved;
    } catch (_) {
      return PreferenceSaveResult.failed;
    } finally {
      if (!_disposed) {
        _state = LanguageBibleState(service.preferences, query: state.query);
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    service.removeListener(_onPreferencesChanged);
    super.dispose();
  }
}

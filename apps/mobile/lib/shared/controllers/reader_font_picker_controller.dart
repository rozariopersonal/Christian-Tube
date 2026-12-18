import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mobile/shared/ui/language_meta.dart';

/// Immutable snapshot of the font browser.
@immutable
class ReaderFontPickerState {
  final String language;
  final String category;
  final Map<String, String> selections;
  final Map<String, String> pending;
  final Map<String, String> failures;

  const ReaderFontPickerState({
    required this.language,
    this.category = 'all',
    this.selections = const {},
    this.pending = const {},
    this.failures = const {},
  });

  String? get selectedFont => selections[language];
  String? get pendingFont => pending[language];
  String? get failedFont => failures[language];

  ReaderFontPickerState copyWith({
    String? language,
    String? category,
    Map<String, String>? selections,
    Map<String, String>? pending,
    Map<String, String>? failures,
  }) =>
      ReaderFontPickerState(
        language: language ?? this.language,
        category: category ?? this.category,
        selections: Map.unmodifiable(selections ?? this.selections),
        pending: Map.unmodifiable(pending ?? this.pending),
        failures: Map.unmodifiable(failures ?? this.failures),
      );
}

/// Coordinates selection, font registration and per-language persistence.
class ReaderFontPickerController extends ChangeNotifier {
  final ReaderAppearance appearance;
  final Future<bool> Function(String, String) ensureFont;
  final bool Function(String) isReady;
  final List<String> languages;
  final VoidCallback? onFontSelected;
  final Map<String, int> _requests = {};
  bool _disposed = false;
  final Map<String, String> _committed = {};
  final Set<String> _completed = {};
  late ReaderFontPickerState _state;
  ReaderFontPickerState get state => _state;

  static String languageKey(String raw) {
    final code = LanguageMeta.canonicalCode(raw);
    const aliases = {
      'tam': 'ta',
      'mal': 'ml',
      'tel': 'te',
      'hin': 'hi',
      'kan': 'kn',
      'eng': 'en',
    };
    return aliases[code] ?? code;
  }

  ReaderFontPickerController({
    required this.appearance,
    required Iterable<String> selectedLanguages,
    Future<bool> Function(String, String)? ensureFont,
    bool Function(String)? isReady,
    this.onFontSelected,
  })  : ensureFont = ensureFont ?? ReaderFontsService.instance.ensureResolved,
        isReady = isReady ?? ReaderFontsService.instance.isReady,
        languages = List.unmodifiable(
          selectedLanguages
              .map(languageKey)
              .where((code) => code.isNotEmpty && code != 'all')
              .toSet(),
        ) {
    final active = languageKey(appearance.languageCode);
    final initial = languages.contains(active) || languages.isEmpty
        ? active
        : languages.first;
    _state = ReaderFontPickerState(
      language: initial,
      selections: Map.unmodifiable({active: appearance.fontFamily}),
    );
    _committed[active] = appearance.fontFamily;
    for (final language in languages) {
      if (language != active) unawaited(_restore(language));
    }
  }

  Future<void> _restore(String language) async {
    try {
      final font = await appearance.fontForLanguage(language);
      if (_disposed || _state.selections.containsKey(language)) return;
      _committed[language] = font;
      _state = _state.copyWith(
        selections: {..._state.selections, language: font},
      );
      notifyListeners();
    } catch (_) {
      // The catalog remains usable if preferences are unavailable.
    }
  }

  void selectLanguage(String language) {
    if (!languages.contains(language) || language == state.language) return;
    _state = state.copyWith(language: language, category: 'all');
    notifyListeners();
  }

  void selectCategory(String category) {
    _state = state.copyWith(category: category);
    notifyListeners();
  }

  List<ScriptureFontOption> get fonts {
    final all = ScriptureThemeCatalog.getFontsForLanguage(state.language);
    if (state.category == 'all') return all;
    return all.where((font) => categoryFor(font) == state.category).toList();
  }

  static String categoryFor(ScriptureFontOption font) {
    if (font.category?.isNotEmpty == true) return font.category!;
    final subtitle = font.subtitle.toLowerCase();
    if (subtitle.contains('script') ||
        subtitle.contains('handwritten') ||
        subtitle.contains('calligraphy') ||
        subtitle.contains('devotional')) {
      return 'handwriting';
    }
    if (subtitle.contains('display') ||
        subtitle.contains('roman') ||
        subtitle.contains('monumental') ||
        subtitle.contains('rounded')) return 'display';
    if (subtitle.contains('sans') ||
        subtitle.contains('clean') ||
        subtitle.contains('contemporary') ||
        subtitle.contains('modern')) return 'sans';
    if (subtitle.contains('serif') ||
        subtitle.contains('literature') ||
        subtitle.contains('editorial') ||
        subtitle.contains('reading')) return 'serif';
    return '';
  }

  bool fontReady(ScriptureFontOption font, String? family) =>
      family == null || isReady(family) || _completed.contains(font.id);

  Future<void> selectFont(ScriptureFontOption font) async {
    final language = state.language;
    if (state.pending[language] == font.id) return;
    final request = (_requests[language] ?? 0) + 1;
    _requests[language] = request;
    final previous = _committed[language] ??
        ScriptureThemeCatalog.getDefaultFontForLanguage(language);
    final family = ScriptureThemeCatalog.resolveFontFamily(
      font.id,
      font.languageCode ?? language,
    );
    final ready = fontReady(font, family);
    _state = state.copyWith(
      selections: {...state.selections, language: font.id},
      pending: {...state.pending}..remove(language),
      failures: {...state.failures}..remove(language),
    );
    if (!ready) {
      _state = state.copyWith(pending: {...state.pending, language: font.id});
    }
    notifyListeners();
    var success = ready;
    if (!ready) {
      try {
        success = await ensureFont(font.id, font.languageCode ?? language);
      } catch (_) {
        success = false;
      }
    }
    if (_requests[language] != request) return;
    if (_disposed) {
      if (success) await appearance.setFontForLanguage(language, font.id);
      return;
    }
    _state = state.copyWith(
      pending: {...state.pending}..remove(language),
      selections: {...state.selections, language: success ? font.id : previous},
      failures: success
          ? ({...state.failures}..remove(language))
          : {...state.failures, language: font.id},
    );
    if (success) {
      _committed[language] = font.id;
      _completed.add(font.id);
      await appearance.setFontForLanguage(language, font.id);
      if (_disposed || _requests[language] != request) return;
      onFontSelected?.call();
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

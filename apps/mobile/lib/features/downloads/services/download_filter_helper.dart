import '../../books/models/book.dart';
import '../../dictionary/services/dictionary_download_manager.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/models/scripture_theme_state.dart';
import '../models/downloads_state.dart';
import 'download_language_resolver.dart';

/// Pure filtering, search, and catalog-building helpers for [DownloadsController].
class DownloadFilterHelper {
  const DownloadFilterHelper._();

  static const List<String> fontLanguageCodes = [
    'en',
    'tam',
    'mal',
    'tel',
    'hin',
    'kan',
  ];

  static const Set<String> _indianCodes = {
    'ta',
    'ml',
    'te',
    'kn',
    'hi',
    'bn',
    'mr',
    'pa',
    'ur',
    'gu',
    'as',
    'ne',
    'si',
  };

  static const Set<String> _europeanCodes = {
    'de',
    'es',
    'fr',
    'it',
    'nl',
    'pl',
    'hu',
    'sv',
    'da',
    'fi',
    'cs',
    'hr',
    'sq',
    'pt',
    'ro',
    'ru',
  };

  /// Builds the flattened list of downloadable reader fonts across all supported languages.
  static List<DownloadFontItem> buildFontCatalog() {
    final result = <DownloadFontItem>[];
    for (final lang in fontLanguageCodes) {
      final options = ScriptureThemeCatalog.getFontsForLanguage(lang);
      for (final opt in options) {
        final effectiveLang = opt.languageCode ?? lang;
        final family =
            ScriptureThemeCatalog.resolveFontFamily(opt.id, effectiveLang) ??
                opt.id;
        final canonical = DownloadLanguageResolver.canonicalCode(effectiveLang);
        final sub = opt.subtitle.toLowerCase();
        final isReading = sub.contains('serif') ||
            sub.contains('clean') ||
            sub.contains('reading') ||
            sub.contains('literature') ||
            sub.contains('contemporary');
        result.add(
          DownloadFontItem(
            option: opt,
            languageCode: effectiveLang,
            canonicalLang: canonical,
            fontFamily: family,
            isReadingStyle: isReading,
          ),
        );
      }
    }
    return result;
  }

  /// Checks whether [rawLang] matches [filterLabel] (supports `'All'`, group
  /// labels like `'Indian'`/`'European'`/`'Global'`/`'Biblical'`, canonical ISO
  /// codes, or English display names).
  static bool matchesLanguageFilter(
    String rawLang,
    String filterLabel, {
    bool isBiblical = false,
  }) {
    if (filterLabel == 'All' || filterLabel.trim().isEmpty) return true;
    final normFilter = filterLabel.trim().toLowerCase();
    final canonical = DownloadLanguageResolver.canonicalCode(rawLang);

    if (normFilter == 'biblical') {
      return isBiblical || canonical == 'biblical';
    }
    if (normFilter == 'indian') {
      return _indianCodes.contains(canonical);
    }
    if (normFilter == 'european') {
      return _europeanCodes.contains(canonical);
    }
    if (normFilter == 'global') {
      return !isBiblical && !_indianCodes.contains(canonical);
    }

    final filterCanonical = DownloadLanguageResolver.canonicalCode(filterLabel);
    if (canonical == filterCanonical) return true;

    final display = DownloadLanguageResolver.displayName(rawLang).toLowerCase();
    return display == normFilter;
  }

  static List<BibleVersionMeta> filterBibles({
    required List<BibleVersionMeta> items,
    required String query,
    required String languageFilter,
    required bool savedOnly,
    required bool Function(String id) isInstalled,
  }) {
    final q = query.trim().toLowerCase();
    return items.where((b) {
      if (savedOnly && !isInstalled(b.id)) return false;
      if (!matchesLanguageFilter(b.languageCode, languageFilter) &&
          !matchesLanguageFilter(b.language, languageFilter)) {
        return false;
      }
      if (q.isNotEmpty) {
        final match = b.name.toLowerCase().contains(q) ||
            b.id.toLowerCase().contains(q) ||
            b.language.toLowerCase().contains(q) ||
            b.description.toLowerCase().contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();
  }

  static List<Book> filterBooks({
    required List<Book> items,
    required String query,
    required String languageFilter,
    required bool savedOnly,
    required bool Function(String id) isInstalled,
  }) {
    final q = query.trim().toLowerCase();
    return items.where((b) {
      if (savedOnly && !isInstalled(b.id)) return false;
      if (!matchesLanguageFilter(b.language, languageFilter)) return false;
      if (q.isNotEmpty) {
        final langName =
            DownloadLanguageResolver.displayName(b.language).toLowerCase();
        final match = b.title.toLowerCase().contains(q) ||
            b.author.toLowerCase().contains(q) ||
            b.subject.toLowerCase().contains(q) ||
            langName.contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();
  }

  static List<ArticleLanguagePack> filterArticles({
    required List<ArticleLanguagePack> items,
    required String query,
    required String languageFilter,
    required bool savedOnly,
    required bool Function(String code) isInstalled,
  }) {
    final q = query.trim().toLowerCase();
    return items.where((a) {
      if (savedOnly && !isInstalled(a.code)) return false;
      if (!matchesLanguageFilter(a.code, languageFilter)) return false;
      if (q.isNotEmpty) {
        final match = a.languageName.toLowerCase().contains(q) ||
            a.nativeName.toLowerCase().contains(q) ||
            a.code.toLowerCase().contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();
  }

  static List<DictionaryMeta> filterDictionaries({
    required List<DictionaryMeta> items,
    required String query,
    required String languageFilter,
    required bool savedOnly,
    required bool Function(String id) isInstalled,
  }) {
    final q = query.trim().toLowerCase();
    return items.where((d) {
      if (savedOnly && !isInstalled(d.id)) return false;
      if (!matchesLanguageFilter(
        d.languageCode,
        languageFilter,
        isBiblical: d.isBiblical,
      )) {
        return false;
      }
      if (q.isNotEmpty) {
        final match = d.name.toLowerCase().contains(q) ||
            d.language.toLowerCase().contains(q) ||
            d.description.toLowerCase().contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();
  }

  static List<DownloadFontItem> filterFonts({
    required List<DownloadFontItem> items,
    required String query,
    required String languageFilter,
    required bool savedOnly,
    required bool Function(DownloadFontItem item) isInstalled,
  }) {
    final q = query.trim().toLowerCase();
    return items.where((f) {
      if (savedOnly && !isInstalled(f)) return false;
      if (!matchesLanguageFilter(f.canonicalLang, languageFilter)) return false;
      if (q.isNotEmpty) {
        final langName =
            DownloadLanguageResolver.displayName(f.canonicalLang).toLowerCase();
        final match = f.option.name.toLowerCase().contains(q) ||
            f.option.subtitle.toLowerCase().contains(q) ||
            langName.contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();
  }

  static List<AudioDownloadedSeriesItem> filterAudio({
    required List<AudioDownloadedSeriesItem> items,
    required String query,
  }) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return items;
    return items
        .where((a) =>
            a.title.toLowerCase().contains(q) ||
            a.seriesId.toLowerCase().contains(q))
        .toList();
  }
}

import '../../../shared/ui/language_meta.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';

/// Resolves the onboarding Bible from the user's ordered language selection.
///
/// The map is deliberately explicit: catalog order is not a product decision,
/// and unsupported languages must not silently receive an unrelated version.
class OnboardingBibleVersionResolver {
  OnboardingBibleVersionResolver._();

  static const Map<String, String> preferredVersionByLanguage = {
    'en': 'NLT',
    'ta': 'TAOBVSI',
    'hi': 'HIN_IRV',
    'te': 'TEL_IRV',
    'kn': 'KAN_IRV',
    'ml': 'MAL_IRV',
    'gu': 'GUJ_IRV',
    'mr': 'MAR_MCV',
    'bn': 'BEN_BCV',
    'pa': 'PAN_PCV',
    'de': 'LUTHER1545',
    'es': 'SSE',
    'fr': 'MARTIN',
    'it': 'RIVEDUTA',
    'pl': 'POLGDANSKA',
    'hu': 'KAROLI',
    'ja': 'JAPKOUGO',
    'ko': 'KOREAN',
  };

  /// Returns the preferred matching version for the first selected language
  /// with a catalog entry. A previously selected [currentVersionId] is kept
  /// when its language remains selected. Returns an empty string if no
  /// selected language has a Bible in the catalog.
  static String resolve(
    Iterable<String> languages, {
    String? currentVersionId,
  }) {
    final orderedLanguages = <String>[];
    final seenLanguages = <String>{};
    for (final raw in languages) {
      final language = _normalizeLanguage(raw);
      if (language.isNotEmpty &&
          language != 'all' &&
          seenLanguages.add(language)) {
        orderedLanguages.add(language);
      }
    }
    if (orderedLanguages.isEmpty) return '';

    final catalog = BibleDownloadManager.availableVersions();
    final currentId = currentVersionId?.trim().toUpperCase();
    if (currentId != null && currentId.isNotEmpty) {
      for (final version in catalog) {
        if (version.id.toUpperCase() == currentId &&
            orderedLanguages.any((language) => _matches(version, language))) {
          return version.id;
        }
      }
    }

    for (final language in orderedLanguages) {
      final preferredId = preferredVersionByLanguage[language];
      if (preferredId != null) {
        for (final version in catalog) {
          if (version.id.toUpperCase() == preferredId &&
              _matches(version, language)) {
            return version.id;
          }
        }
      }

      // If a preferred catalog entry is later removed, choose the first
      // catalog version that genuinely matches this language, excluding the
      // retired NASB default from automatic selection.
      for (final version in catalog) {
        if (version.id.toUpperCase() != 'NASB' && _matches(version, language)) {
          return version.id;
        }
      }
    }
    return '';
  }

  /// Returns all catalog Bible versions matching [languages] (in language
  /// selection order, deduplicated). Falls back to English catalog entries when
  /// none of the selected languages have a catalog version.
  static List<BibleVersionMeta> availableForLanguages(
    Iterable<String> languages, {
    bool includeEnglishFallback = true,
  }) {
    final orderedLanguages = <String>[];
    final seenLanguages = <String>{};
    for (final raw in languages) {
      final language = _normalizeLanguage(raw);
      if (language.isNotEmpty &&
          language != 'all' &&
          seenLanguages.add(language)) {
        orderedLanguages.add(language);
      }
    }

    final catalog = BibleDownloadManager.availableVersions();
    final result = <BibleVersionMeta>[];
    final seenIds = <String>{};
    for (final language in orderedLanguages) {
      for (final version in catalog) {
        if (_matches(version, language) && seenIds.add(version.id)) {
          result.add(version);
        }
      }
    }

    if (result.isEmpty && includeEnglishFallback) {
      for (final version in catalog) {
        if (_matches(version, 'en') && seenIds.add(version.id)) {
          result.add(version);
        }
      }
    }
    return List<BibleVersionMeta>.unmodifiable(result);
  }

  static String _normalizeLanguage(String raw) {
    final normalized = raw.trim().toLowerCase().replaceAll('_', '-');
    if (normalized.isEmpty) return '';
    final baseCode = normalized.split('-').first;
    return LanguageMeta.canonicalCode(baseCode);
  }

  static bool _matches(BibleVersionMeta version, String language) {
    return _normalizeLanguage(version.languageCode) == language ||
        LanguageMeta.canonicalCode(version.language) == language;
  }
}

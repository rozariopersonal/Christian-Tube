import '../../../shared/ui/language_meta.dart';

/// Pure helper normalizing language identifiers across Bibles, Books, Articles,
/// Dictionaries, and Reader Fonts using [LanguageMeta].
class DownloadLanguageResolver {
  const DownloadLanguageResolver._();

  static const Map<String, String> _aliasToCanonical = {
    'eng': 'en',
    'tam': 'ta',
    'mal': 'ml',
    'tel': 'te',
    'hin': 'hi',
    'kan': 'kn',
    'biblical': 'biblical',
    'biblical languages': 'biblical',
  };

  static const Map<String, String> _canonicalToFontCode = {
    'en': 'en',
    'ta': 'tam',
    'ml': 'mal',
    'te': 'tel',
    'hi': 'hin',
    'kn': 'kan',
  };

  static const Map<String, String> _extraDisplayNames = {
    'biblical': 'Biblical',
    'nl': 'Dutch',
    'sv': 'Swedish',
    'da': 'Danish',
    'fi': 'Finnish',
    'cs': 'Czech',
    'hr': 'Croatian',
    'sq': 'Albanian',
    'vi': 'Vietnamese',
    'zh-hant': 'Chinese (Traditional)',
    'tl': 'Tagalog',
    'eo': 'Esperanto',
    'ur': 'Urdu',
    'as': 'Assamese',
  };

  /// Returns a canonical lowercase language code (e.g. `'en'`, `'ta'`, `'ml'`,
  /// `'te'`, `'hi'`, `'kn'`, `'biblical'`, `'all'`).
  static String canonicalCode(String raw) {
    final lower = raw.trim().toLowerCase();
    if (lower.isEmpty) return '';
    if (lower == 'all') return 'all';
    final aliased = _aliasToCanonical[lower];
    if (aliased != null) return aliased;
    return LanguageMeta.canonicalCode(raw);
  }

  /// Returns a human-readable English display name for [raw] (e.g. `'Tamil'`,
  /// `'Biblical'`, `'All'`).
  static String displayName(String raw) {
    final code = canonicalCode(raw);
    if (code.isEmpty) return raw.trim();
    if (code == 'all') return 'All';

    final extra = _extraDisplayNames[code];
    if (extra != null) return extra;

    final meta = LanguageMeta.allLanguages[code];
    if (meta != null) return meta.englishName;

    final trimmed = raw.trim();
    if (trimmed.length > 2) {
      return trimmed[0].toUpperCase() + trimmed.substring(1);
    }
    return code.toUpperCase();
  }

  /// Maps a canonical (or raw) language identifier to the 3-letter/short code
  /// expected by [ScriptureThemeCatalog.getFontsForLanguage].
  static String fontCatalogCodeForCanonical(String canonical) {
    final code = canonicalCode(canonical);
    return _canonicalToFontCode[code] ?? (code.isEmpty ? 'en' : code);
  }
}

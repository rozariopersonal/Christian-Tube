import '../ui/language_meta.dart';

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

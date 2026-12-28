import 'package:flutter/painting.dart';

/// Sentence boundaries used by tap-to-select reader text.
///
/// Offsets are UTF-16 offsets, matching Flutter's text selection APIs.
class ReaderSentenceRanges {
  const ReaderSentenceRanges._();

  static const _abbreviations = <String>{
    'mr',
    'mrs',
    'ms',
    'dr',
    'prof',
    'rev',
    'st',
    'fr',
    'sr',
    'jr',
    'vs',
    'v',
    'vv',
    'cf',
    'eg',
    'e.g',
    'ie',
    'i.e',
    'etc',
    'al',
    'no',
    'vol',
    'ch',
    'p',
    'pp',
    'fig',
    'gen',
    'ex',
    'ps',
    'prov',
    'isa',
    'matt',
    'rom',
    'cor',
    'gal',
    'eph',
    'phil',
    'col',
    'thess',
    'tim',
    'tit',
    'heb',
    'jas',
    'pet',
  };

  static List<TextRange> inText(
    String text, {
    List<TextRange> protectedRanges = const [],
  }) {
    final ranges = <TextRange>[];
    var start = 0;
    var i = 0;
    while (i < text.length) {
      final char = text[i];
      if (!_isTerminator(char)) {
        i++;
        continue;
      }

      var punctEnd = i + 1;
      while (punctEnd < text.length && _isTerminator(text[punctEnd])) {
        punctEnd++;
      }

      if (_shouldIgnoreTerminator(
        text,
        i,
        punctEnd,
        _skipWhitespace(text, start, text.length),
        protectedRanges,
      )) {
        i = punctEnd;
        continue;
      }

      var end = punctEnd;
      while (end < text.length && _isClosingPunctuation(text[end])) {
        end++;
      }
      if (end < text.length && !_isWhitespace(text[end])) {
        i = end;
        continue;
      }

      final trimmedStart = _skipWhitespace(text, start, end);
      final trimmedEnd = _trimWhitespace(text, trimmedStart, end);
      if (trimmedStart < trimmedEnd) {
        ranges.add(TextRange(start: trimmedStart, end: trimmedEnd));
      }
      start = end;
      i = end;
    }

    final trimmedStart = _skipWhitespace(text, start, text.length);
    final trimmedEnd = _trimWhitespace(text, trimmedStart, text.length);
    if (trimmedStart < trimmedEnd) {
      ranges.add(TextRange(start: trimmedStart, end: trimmedEnd));
    }
    return ranges;
  }

  static TextRange? containing(List<TextRange> ranges, int offset) {
    for (final range in ranges) {
      if (range.start <= offset && offset < range.end) return range;
    }
    return null;
  }

  static bool _shouldIgnoreTerminator(
    String text,
    int punctStart,
    int punctEnd,
    int segmentStart,
    List<TextRange> protectedRanges,
  ) {
    for (final range in protectedRanges) {
      if (punctStart >= range.start && punctStart < range.end) {
        return true;
      }
    }

    final firstChar = text[punctStart];
    final punctCount = punctEnd - punctStart;

    if ((firstChar == '.' || firstChar == '\u2026') &&
        (punctCount > 1 || firstChar == '\u2026')) {
      final nextIdx = _skipWhitespace(text, punctEnd, text.length);
      if (nextIdx < text.length && _isLowerAscii(text.codeUnitAt(nextIdx))) {
        return true;
      }
    }

    if (firstChar != '.' || punctCount != 1) return false;

    var checkEnd = punctEnd;
    while (checkEnd < text.length && _isClosingPunctuation(text[checkEnd])) {
      checkEnd++;
    }
    if (checkEnd < text.length && !_isWhitespace(text[checkEnd])) {
      return true;
    }

    var wordStart = punctStart;
    while (wordStart > segmentStart && !_isWhitespace(text[wordStart - 1])) {
      wordStart--;
    }
    final prefix = text.substring(wordStart, punctStart).replaceAll(
          RegExp(r'^[\(\["\x27\u2018\u201C]+'),
          '',
        );
    if (prefix.isEmpty) return false;

    if (wordStart == segmentStart && RegExp(r'^\d+$').hasMatch(prefix)) {
      return true;
    }

    if (_abbreviations.contains(prefix.toLowerCase())) {
      return true;
    }

    // Single capital initial like "C. H. Spurgeon" or "J. Taylor"
    if (prefix.length == 1 && _isUpperAscii(prefix.codeUnitAt(0))) {
      final nextIdx = _skipWhitespace(text, punctEnd, text.length);
      if (nextIdx < text.length) {
        final nextCode = text.codeUnitAt(nextIdx);
        if (_isUpperAscii(nextCode) || _isLowerAscii(nextCode)) {
          return true;
        }
      }
    }

    return false;
  }

  static bool _isTerminator(String char) =>
      char == '.' ||
      char == '!' ||
      char == '?' ||
      char == '\u2026' ||
      char == '\u0964' || // Devanagari danda ।
      char == '\u0965' || // Devanagari double danda ॥
      char == '\u3002' || // CJK full stop 。
      char == '\uFF01' || // Full-width !
      char == '\uFF1F'; // Full-width ?

  static bool _isClosingPunctuation(String char) =>
      char == '"' ||
      char == "'" ||
      char == '\u2019' ||
      char == '\u201D' ||
      char == ')' ||
      char == ']' ||
      char == '}' ||
      char == '\u00BB';

  static bool _isWhitespace(String char) => char.trim().isEmpty;

  static bool _isUpperAscii(int code) => code >= 0x41 && code <= 0x5A;

  static bool _isLowerAscii(int code) => code >= 0x61 && code <= 0x7A;

  static int _skipWhitespace(String text, int start, int end) {
    while (start < end && _isWhitespace(text[start])) {
      start++;
    }
    return start;
  }

  static int _trimWhitespace(String text, int start, int end) {
    while (end > start && _isWhitespace(text[end - 1])) {
      end--;
    }
    return end;
  }
}

import 'package:flutter/painting.dart';

/// Sentence boundaries used by tap-to-select reader text.
///
/// Offsets are UTF-16 offsets, matching Flutter's text selection APIs.
class ReaderSentenceRanges {
  const ReaderSentenceRanges._();

  static List<TextRange> inText(String text) {
    final ranges = <TextRange>[];
    var start = 0;
    for (var i = 0; i < text.length; i++) {
      final char = text[i];
      if (char != '.' && char != '!' && char != '?' && char != '\u2026') {
        continue;
      }

      var end = i + 1;
      while (end < text.length && _isClosingPunctuation(text[end])) {
        end++;
      }
      if (end < text.length && !_isWhitespace(text[end])) continue;

      final trimmedStart = _skipWhitespace(text, start, end);
      final trimmedEnd = _trimWhitespace(text, trimmedStart, end);
      if (trimmedStart < trimmedEnd) {
        ranges.add(TextRange(start: trimmedStart, end: trimmedEnd));
      }
      start = end;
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

  static bool _isClosingPunctuation(String char) =>
      char == '"' ||
      char == "'" ||
      char == '\u2019' ||
      char == '\u201D' ||
      char == ')' ||
      char == ']' ||
      char == '}';

  static bool _isWhitespace(String char) => char.trim().isEmpty;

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

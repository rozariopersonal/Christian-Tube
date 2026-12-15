/// A run of quote text, flagged when it matches a query term.
class HighlightSpan {
  final String text;
  final bool isMatch;
  const HighlightSpan(this.text, this.isMatch);
}

/// Splits [text] into spans, marking words that share a stem with any query
/// term (e.g. "forgiveness" matches "forgive", "forgiven").
List<HighlightSpan> splitHighlights(String text, String query) {
  final stems = RegExp(r"[\p{L}\p{N}']+", unicode: true)
      .allMatches(query.toLowerCase())
      .map((m) => m.group(0)!)
      .where((t) => t.length >= 3)
      .map((t) => t.length >= 6 ? t.substring(0, 6) : t)
      .toSet();
  if (stems.isEmpty || text.isEmpty) return [HighlightSpan(text, false)];

  final spans = <HighlightSpan>[];
  var cursor = 0;
  for (final m in RegExp(r"[\p{L}\p{N}']+", unicode: true).allMatches(text)) {
    final word = m.group(0)!.toLowerCase();
    if (!stems.any(word.startsWith)) continue;
    if (m.start > cursor) {
      spans.add(HighlightSpan(text.substring(cursor, m.start), false));
    }
    spans.add(HighlightSpan(text.substring(m.start, m.end), true));
    cursor = m.end;
  }
  if (cursor < text.length) {
    spans.add(HighlightSpan(text.substring(cursor), false));
  }
  return spans;
}

/// Formats seconds as `m:ss` or `h:mm:ss`.
String formatMomentTime(int seconds) {
  final h = seconds ~/ 3600;
  final m = (seconds % 3600) ~/ 60;
  final s = seconds % 60;
  final ss = s.toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$ss' : '$m:$ss';
}

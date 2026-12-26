import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/services/reader_sentence_ranges.dart';

void main() {
  test('splits a paragraph into trimmed sentence ranges', () {
    const text = '  First sentence. “Second sentence!”  Last one';
    final ranges = ReaderSentenceRanges.inText(text);
    expect(ranges.map((r) => text.substring(r.start, r.end)), [
      'First sentence.',
      '“Second sentence!”',
      'Last one',
    ]);
  });

  test('does not split punctuation without following whitespace', () {
    const text = 'A.B test. Next?';
    final ranges = ReaderSentenceRanges.inText(text);
    expect(ranges.map((r) => text.substring(r.start, r.end)), [
      'A.B test.',
      'Next?',
    ]);
  });

  test('finds the sentence containing an offset', () {
    final ranges = ReaderSentenceRanges.inText('One. Two.');
    expect(
      ReaderSentenceRanges.containing(ranges, 6),
      const TextRange(start: 5, end: 9),
    );
    expect(ReaderSentenceRanges.containing(ranges, 9), isNull);
  });
}

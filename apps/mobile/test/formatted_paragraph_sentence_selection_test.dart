import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/books/models/book_line.dart';
import 'package:mobile/features/books/models/book_highlight.dart';
import 'package:mobile/features/books/widgets/formatted_paragraph.dart';
import 'package:mobile/shared/services/reader_appearance.dart';

void main() {
  test('formatted book text attaches the sentence range to its spans', () {
    TextRange? selected;
    final recognizers = <TapGestureRecognizer>[];
    final line = BookLine(
      bookId: 'book',
      chapterIndex: 1,
      pageNumber: 1,
      lineNumber: 1,
      text: 'First sentence. Second sentence!',
      contentType: 'p',
    );
    final spans = FormattedParagraphBuilder.build(
      line.text,
      Colors.black,
      AppTokens.light,
      ReaderAppearance(),
      const <BookHighlight>[],
      sourceLines: [line],
      makeRecognizer: (_, __) => TapGestureRecognizer(),
      makeSentenceRecognizer: (range) {
        final recognizer = TapGestureRecognizer()
          ..onTap = () => selected = range;
        recognizers.add(recognizer);
        return recognizer;
      },
    );

    final secondSentence = spans
        .whereType<TextSpan>()
        .firstWhere((span) => span.text?.contains('Second') == true);
    (secondSentence.recognizer! as TapGestureRecognizer).onTap!();
    expect(selected, const TextRange(start: 16, end: 32));
    for (final recognizer in recognizers) {
      recognizer.dispose();
    }
  });
}

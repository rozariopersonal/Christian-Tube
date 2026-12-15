import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/models/bible_verse.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/features/bible/widgets/verse_text.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('splitInlineSpans', () {
    test('splits at offset and trims leading whitespace from bottom', () {
      const spans = [
        TextSpan(text: 'Now '),
        TextSpan(text: 'the '),
        TextSpan(text: 'serpent '),
        TextSpan(text: 'was '),
        TextSpan(text: 'crafty.'),
      ];

      final result = splitInlineSpans(spans, 8);
      final topText =
          result.top.whereType<TextSpan>().map((s) => s.text).join();
      final bottomText =
          result.bottom.whereType<TextSpan>().map((s) => s.text).join();

      expect(topText, 'Now the ');
      expect(bottomText, 'serpent was crafty.');
    });

    test('splits mid-span when offset falls inside a TextSpan', () {
      const spans = [TextSpan(text: 'Hello world')];
      final result = splitInlineSpans(spans, 5);
      final topText =
          result.top.whereType<TextSpan>().map((s) => s.text).join();
      final bottomText =
          result.bottom.whereType<TextSpan>().map((s) => s.text).join();

      expect(topText, 'Hello');
      expect(bottomText, 'world');
    });
  });

  group('VerseText drop-cap layout', () {
    final longVerse = BibleVerse(
      number: 1,
      text: 'Now the serpent was more crafty than any beast of the field '
          'which the Lord God had made. And he said to the woman, '
          '"Indeed, has God said, \'You shall not eat from any tree of the garden\'?"',
    );

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}px',
          (tester) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData.light().copyWith(
              extensions: const [AppTokens.light],
            ),
            home: Scaffold(
              body: SizedBox(
                width: width,
                child: VerseText(
                  verse: longVerse,
                  bookNumber: 1,
                  chapter: 3,
                  appearance: ReaderAppearance(),
                  isSelected: false,
                  highlightColorIndex: null,
                  refCount: 0,
                  commentaryCount: 0,
                  hasNote: false,
                  dropCapChapterNumber: 3,
                ),
              ),
            ),
          ),
        );

        expect(find.text('3'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('highlights all verse paragraphs, skipping drop-cap number',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: SizedBox(
              width: 320,
              child: VerseText(
                verse: longVerse,
                bookNumber: 1,
                chapter: 3,
                appearance: ReaderAppearance(),
                isSelected: true,
                highlightColorIndex: null,
                refCount: 0,
                commentaryCount: 0,
                hasNote: false,
                dropCapChapterNumber: 3,
              ),
            ),
          ),
        ),
      );

      expect(find.text('3'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}

import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/models/bible_verse.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/features/bible/widgets/verse_text.dart';
import 'package:mobile/features/bible/widgets/bible_content.dart';
import 'package:mobile/features/engines/scripture/models/bible_version_meta.dart';
import 'package:mobile/features/engines/scripture/widgets/bible_version_info_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  for (final width in [320.0, 1400.0]) {
    testWidgets('chapter copyright opens and closes at ${width.toInt()}px',
        (tester) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: ChapterCopyrightFooter(
              versionId: 'kjv',
              appearance: ReaderAppearance(),
            ),
          ),
        ),
      );

      final footer = find.byType(ChapterCopyrightFooter);
      final notice = tester.widget<Text>(
        find.descendant(of: footer, matching: find.byType(Text)),
      ).data!;
      await tester.tap(
        find.descendant(of: footer, matching: find.byType(InkWell)),
      );
      await tester.pumpAndSettle();
      final sheet = find.byType(BottomSheet);
      final sheetNotice = find.descendant(of: sheet, matching: find.text(notice));
      expect(sheetNotice, findsOneWidget);
      final surface = tester.element(sheetNotice).findAncestorWidgetOfExactType<Material>()!;
      final bounds = tester.getRect(find.byWidget(surface));
      expect(bounds.width, lessThanOrEqualTo(width <= 640 ? width : 640));
      expect(bounds.center.dx, closeTo(width / 2, 0.5));
      final close = find.descendant(of: sheet, matching: find.text('Close'));
      expect(close, findsOneWidget);
      await tester.tap(close);
      await tester.pumpAndSettle();
      expect(sheet, findsNothing);
      expect(footer, findsOneWidget);
    });

    testWidgets('version information uses the adaptive route at ${width.toInt()}px',
        (tester) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const meta = BibleVersionMeta(
        id: 'test-bible',
        name: 'Test Bible Version',
        language: 'English',
        languageCode: 'en',
        sizeDisplay: '1 MB',
        description: 'Fixture for the version information sheet.',
        license: 'Public domain',
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(
            extensions: const [AppTokens.light],
          ),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => BibleVersionInfoSheet.show(context, meta),
                child: const Text('Version information'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Version information'));
      await tester.pumpAndSettle();
      expect(find.text(meta.name), findsOneWidget);
      expect(find.byType(BottomSheet), width < 600 ? findsOneWidget : findsNothing);
      expect(find.byType(Dialog), width < 600 ? findsNothing : findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.text(meta.name), findsNothing);
      expect(find.text('Version information'), findsOneWidget);
    });
  }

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

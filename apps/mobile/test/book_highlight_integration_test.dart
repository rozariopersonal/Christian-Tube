import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/features/books/screens/book_reader_screen.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/shared/services/highlight_usage_service.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

const lineOne =
    'Grace abounds throughout the entire paragraph cleanly across lines';
const lineTwo = 'Second sentence here. Third sentence here.';

void main() {
  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    BookService.instance.overrideDbPath = inMemoryDatabasePath;
    await BookService.instance.initialize();
    final db = await BookService.instance.database as Database;
    await db.insert('books', {
      'id': 'test-book',
      'title': 'Book',
      'author': 'Author',
      'total_pages': 1,
      'total_lines': 2,
      'created_at': '',
    });
    await db.insert('book_chapters', {
      'book_id': 'test-book',
      'chapter_index': 1,
      'chapter_title': 'One',
      'start_page': 1,
      'start_line': 1,
      'end_page': 1,
      'end_line': 2,
    });
    await db.insert('book_content', {
      'book_id': 'test-book',
      'page_number': 1,
      'line_number': 1,
      'chapter_index': 1,
      'content_type': 'p',
      'text': lineOne,
    });
    await db.insert('book_content', {
      'book_id': 'test-book',
      'page_number': 1,
      'line_number': 2,
      'chapter_index': 1,
      'content_type': 'p',
      'text': lineTwo,
    });
  });

  testWidgets(
      'tapping a sentence opens VerseActionBar and persists a cross-layout highlight',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    HighlightUsageService.instance.resetForTest();
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: const BookReaderScreen(bookId: 'test-book'),
      ),
    );
    for (var i = 0; i < 15 && find.text(lineTwo).evaluate().isEmpty; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text(lineOne), findsOneWidget);
    expect(find.text(lineTwo), findsOneWidget);
    expect(find.byType(SelectionArea), findsNothing);
    await tester.pumpAndSettle();

    // Tap the first sentence of lineTwo ("Second sentence here.").
    final lineTwoFinder = find.text(lineTwo);
    final topLeft = tester.getTopLeft(lineTwoFinder);
    await tester.tapAt(topLeft + const Offset(20, 10));
    await tester.pumpAndSettle();

    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.byKey(VerseActionBar.askAiKey), findsNothing);
    expect(find.text('Selected sentence'), findsOneWidget);

    await tester.tap(find.byKey(VerseActionBar.colorDotKey(4)));
    await tester.pumpAndSettle();

    List<dynamic>? highlights;
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump(const Duration(milliseconds: 100));
      highlights = await tester.runAsync(
        () => BookService.instance.getHighlightsForBook('test-book'),
      );
      if (highlights!.isNotEmpty) break;
    }
    expect(highlights, hasLength(1));
    expect(highlights!.single.id, startsWith('book_range_2_'));
    expect(highlights.single.text, 'Second sentence here.');
    expect(highlights.single.color, 4);

    // Switch to paged mode and verify the exact sentence projects onto the paragraph.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: const BookReaderScreen(bookId: 'test-book', useContinuous: false),
      ),
    );
    const combined = '$lineOne $lineTwo';
    for (var i = 0; i < 20 && find.text(combined).evaluate().isEmpty; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text(combined), findsOneWidget);
    final layers = tester
        .widgetList<TextRangeHighlightLayer>(
          find.byType(TextRangeHighlightLayer),
        )
        .toList();
    final expectedStart = combined.indexOf('Second sentence here.');
    final expectedEnd = expectedStart + 'Second sentence here.'.length;
    expect(
      layers.expand((layer) => layer.ranges).any(
            (range) =>
                range.range.start == expectedStart &&
                range.range.end == expectedEnd,
          ),
      isTrue,
    );
  });
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/features/books/screens/book_reader_screen.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/features/books/widgets/book_highlights_sheet.dart';
import 'package:mobile/shared/adapters/web_note_data_adapter.dart';
import 'package:mobile/shared/services/highlight_usage_service.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

const _s1 = 'Alpha truth stands forever.';
const _s2 = 'Beta grace renews the heart.';
const _s3 = 'Gamma peace guards the mind.';

void main() {
  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    BookService.instance.overrideDbPath = inMemoryDatabasePath;
    await BookService.instance.initialize();
    final db = await BookService.instance.database as Database;
    await db.insert('books', {
      'id': 'tap-action-book',
      'title': 'Kingdom Paths',
      'author': 'Test Author',
      'total_pages': 1,
      'total_lines': 3,
      'created_at': '',
    });
    await db.insert('book_chapters', {
      'book_id': 'tap-action-book',
      'chapter_index': 1,
      'chapter_title': 'Chapter One',
      'start_page': 1,
      'start_line': 1,
      'end_page': 1,
      'end_line': 3,
    });
    final lines = [_s1, _s2, _s3];
    for (var i = 0; i < lines.length; i++) {
      await db.insert('book_content', {
        'book_id': 'tap-action-book',
        'page_number': 1,
        'line_number': i + 1,
        'chapter_index': 1,
        'content_type': 'p',
        'text': lines[i],
      });
    }
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    HighlightUsageService.instance.resetForTest();
    NoteService.overrideAdapter = WebNoteDataAdapter();
    await NoteService.resetForTest();
    final db = await BookService.instance.database as Database;
    await db.delete('book_highlights',
        where: 'book_id = ?', whereArgs: ['tap-action-book']);
  });

  tearDown(() async {
    NoteService.overrideAdapter = null;
  });

  Future<void> pumpReader(
    WidgetTester tester, {
    Size size = const Size(390, 844),
  }) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: const BookReaderScreen(bookId: 'tap-action-book'),
      ),
    );
    for (var i = 0; i < 20 && find.text(_s1).evaluate().isEmpty; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
      'supports multi-sentence tap selection, copy, note, highlight recolor and removal via VerseActionBar',
      (tester) async {
    String? copiedText;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copiedText = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(() => tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null));

    await pumpReader(tester);

    // Multi-sentence tap selection: tap s1 then s2.
    await tester.tapAt(tester.getTopLeft(find.text(_s1)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.text('Selected sentence'), findsOneWidget);
    expect(find.text('Kingdom Paths · Page 1'), findsOneWidget);
    expect(find.byKey(VerseActionBar.askAiKey), findsNothing);
    expect(find.byKey(VerseActionBar.bookmarkKey), findsNothing);
    expect(find.byKey(VerseActionBar.studyKey), findsNothing);

    await tester.tapAt(tester.getTopLeft(find.text(_s2)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.text('Selected sentences'), findsOneWidget);

    // Tap s2 again to deselect it -> back to single selected sentence s1.
    await tester.tapAt(tester.getTopLeft(find.text(_s2)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.text('Selected sentence'), findsOneWidget);

    // Save inline note on s1 via VerseActionBar.
    await tester.tap(find.byKey(VerseActionBar.noteKey));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Important truth');
    await tester.tap(find.byKey(VerseActionBar.saveNoteKey));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.edit_note_rounded), findsWidgets);

    // Highlight s1 with color 4.
    await tester.tap(find.byKey(VerseActionBar.colorDotKey(4)));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 150)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsNothing);

    // Tapping highlighted s1 selects it again with clear swatch available and removes highlight.
    await tester.tapAt(tester.getTopLeft(find.text(_s1)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.byIcon(Icons.close_rounded), findsOneWidget);
    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 150)),
    );
    await tester.pumpAndSettle();

    final remaining = await tester.runAsync(
      () => BookService.instance.getHighlightsForBook('tap-action-book'),
    );
    expect(remaining, isEmpty);

    // Select s3 and copy via VerseActionBar.
    await tester.tapAt(tester.getTopLeft(find.text(_s3)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(VerseActionBar.copyKey));
    await tester.pumpAndSettle();
    expect(copiedText, _s3);
    expect(find.byType(VerseActionBar), findsNothing);

    // Open Highlights & Notes sheet and confirm the saved note appears.
    await tester.tap(find.byTooltip('Highlights & Notes'));
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 150)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(BookHighlightsSheet), findsOneWidget);
    expect(find.text('Important truth'), findsOneWidget);

    // Delete the saved note from the Highlights & Notes sheet.
    await tester.tap(find.byTooltip('Delete note').first);
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pumpAndSettle();
    expect(find.text('Important truth'), findsNothing);
    Navigator.of(tester.element(find.byType(BookHighlightsSheet))).pop();
    await tester.pumpAndSettle();

    // Verify Share action invokes without crash and empty tap dismisses the bar.
    await tester.tapAt(tester.getTopLeft(find.text(_s2)) + const Offset(20, 10));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(VerseActionBar.shareKey));
    await tester.pumpAndSettle();
    await tester.tapAt(const Offset(10, 300));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsNothing);
  });

  testWidgets(
      'BookReaderScreen supports paged-mode sentence selection on mobile & wide spread',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(400, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: const BookReaderScreen(bookId: 'tap-action-book', useContinuous: false),
      ),
    );
    final finder = find.textContaining(_s1);
    for (var i = 0; i < 30 && finder.evaluate().isEmpty; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pumpAndSettle();
    expect(finder, findsOneWidget);

    await tester.tapAt(tester.getTopLeft(finder) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
    await tester.tap(find.byKey(VerseActionBar.colorDotKey(4)));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 200)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsNothing);

    final pagedHls = await tester.runAsync(
      () => BookService.instance.getHighlightsForBook('tap-action-book'),
    );
    expect(pagedHls, isNotEmpty);

    // Clear the paged highlight via re-tap + clear swatch.
    await tester.tapAt(tester.getTopLeft(finder) + const Offset(20, 10));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 200)),
    );
    await tester.pumpAndSettle();

    // Verify dual-page spread mode renders sentence selection as well.
    await tester.binding.setSurfaceSize(const Size(1000, 800));
    await tester.pumpAndSettle();
    await tester.tapAt(tester.getTopLeft(finder) + const Offset(20, 10));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
  });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets(
        'BookReaderScreen + VerseActionBar render without overflow at ${width.toInt()}px',
        (tester) async {
      await pumpReader(tester, size: Size(width, 800));
      await tester.tapAt(tester.getTopLeft(find.text(_s1)) + const Offset(20, 10));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pumpAndSettle();
      expect(find.byType(VerseActionBar), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/article_data.dart';
import 'package:mobile/features/articles/models/article_notice_target.dart';
import 'package:mobile/features/articles/screens/article_reader_screen.dart';
import 'package:mobile/features/articles/services/article_sync_service.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/shared/adapters/web_note_data_adapter.dart';
import 'package:mobile/shared/services/highlight_usage_service.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _Articles implements ArticleSyncService {
  @override
  Future<ArticleData?> getArticle(
    String articleId, {
    String? lang,
    ArticleNoticeTarget? noticeTarget,
  }) async =>
      const ArticleData(
        id: 'article1',
        title: 'Example',
        author: 'Author',
        date: '2024-01-01',
        lines: [
          ArticleLine(line: 0, text: 'Grace.'),
          ArticleLine(line: 1, text: 'Grace.'),
        ],
      );

  @override
  Future<void> clearCacheForLanguage(String lang) async {}

  @override
  Future<Map<String, Set<String>>> searchOfflineContent(
    String query, {
    Iterable<String>? languages,
    int limit = 100,
  }) async =>
      const {};
}

class _SentenceArticles implements ArticleSyncService {
  @override
  Future<ArticleData?> getArticle(
    String articleId, {
    String? lang,
    ArticleNoticeTarget? noticeTarget,
  }) async =>
      const ArticleData(
        id: 'sentence-article',
        title: 'Sentence selection',
        author: 'Author',
        date: '2024-01-01',
        lines: [
          ArticleLine(
            line: 0,
            text: 'First sentence? Second sentence!',
          ),
        ],
      );

  @override
  Future<void> clearCacheForLanguage(String lang) async {}

  @override
  Future<Map<String, Set<String>>> searchOfflineContent(
    String query, {
    Iterable<String>? languages,
    int limit = 100,
  }) async =>
      const {};
}

void main() {
  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    BookService.instance.overrideDbPath = inMemoryDatabasePath;
    await BookService.instance.initialize();
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    HighlightUsageService.instance.resetForTest();
    NoteService.overrideAdapter = WebNoteDataAdapter();
    await NoteService.resetForTest();
  });

  tearDown(() {
    NoteService.overrideAdapter = null;
  });

  testWidgets('highlight saves only the tapped repeated article line',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: ArticleReaderScreen(
          articleId: 'article1',
          syncService: _Articles(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(SelectionArea), findsNothing);
    await tester.tapAt(tester.getTopLeft(find.text('Grace.').last) + const Offset(15, 10));
    await tester.pumpAndSettle();

    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.byKey(VerseActionBar.askAiKey), findsNothing);
    expect(find.byKey(VerseActionBar.bookmarkKey), findsNothing);

    await tester.tap(find.byKey(VerseActionBar.colorDotKey(4)));
    await tester.pumpAndSettle();

    final highlights = await tester.runAsync(
      () => BookService.instance.getHighlightsForBook('article_article1_en'),
    );
    expect(highlights, hasLength(1));
    expect(highlights!.single.pageNumber, 2);
    expect(highlights.single.startChar, 0);
    expect(highlights.single.endChar, 6);
    expect(highlights.single.color, 4);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: ArticleReaderScreen(
          articleId: 'article1',
          syncService: _Articles(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 200)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(TextRangeHighlightLayer), findsNWidgets(2));
  });

  testWidgets(
      'tap toggles multiple sentences and persists highlights and notes via VerseActionBar',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: ArticleReaderScreen(
          articleId: 'sentence-article',
          syncService: _SentenceArticles(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Tap first sentence -> opens VerseActionBar.
    final lineFinder = find.text('First sentence? Second sentence!');
    final topLeft = tester.getTopLeft(lineFinder);
    final secondOffset = topLeft + const Offset(320, 10);
    await tester.tapAt(topLeft + const Offset(15, 10));
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.text('Selected sentence'), findsOneWidget);

    // Tap second sentence -> both selected!
    await tester.tapAt(secondOffset);
    await tester.pumpAndSettle();
    expect(find.text('Selected sentences'), findsOneWidget);

    // Tap first sentence again -> deselects first, keeps second selected.
    await tester.tapAt(topLeft + const Offset(15, 10));
    await tester.pumpAndSettle();
    expect(find.text('Selected sentence'), findsOneWidget);

    // Tap second sentence again -> clears selection & dismisses bar.
    await tester.tapAt(secondOffset);
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsNothing);

    // Re-select second sentence and apply highlight.
    await tester.tapAt(secondOffset);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(VerseActionBar.colorDotKey(4)));
    await tester.pumpAndSettle();

    final highlights = await tester.runAsync(
      () => BookService.instance
          .getHighlightsForBook('article_sentence-article_en'),
    );
    expect(highlights, hasLength(1));
    expect(highlights!.single.text, 'Second sentence!');
    expect(highlights.single.startChar, 16);
    expect(highlights.single.endChar, 32);

    // Tap highlighted sentence again -> opens VerseActionBar with clear swatch, removes it.
    await tester.tapAt(secondOffset);
    await tester.pumpAndSettle();
    expect(find.byType(VerseActionBar), findsOneWidget);
    expect(find.byIcon(Icons.close_rounded), findsOneWidget);
    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pumpAndSettle();

    final cleared = await tester.runAsync(
      () => BookService.instance
          .getHighlightsForBook('article_sentence-article_en'),
    );
    expect(cleared, isEmpty);

    // Select first sentence -> open Note, save, verify note badge, delete note, copy.
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copied = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(() {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      );
    });

    await tester.tapAt(topLeft + const Offset(15, 10));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(VerseActionBar.noteKey));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Article insight');
    await tester.tap(find.byKey(VerseActionBar.saveNoteKey));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.edit_note_rounded), findsWidgets);

    // Dismiss SnackBar before interacting with VerseActionBar again.
    ScaffoldMessenger.of(tester.element(find.byType(VerseActionBar)))
        .hideCurrentSnackBar();
    await tester.pumpAndSettle();

    // Update / delete note by saving empty string.
    await tester.tap(find.byKey(VerseActionBar.noteKey));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '');
    await tester.tap(find.byKey(VerseActionBar.saveNoteKey));
    await tester.pumpAndSettle();

    ScaffoldMessenger.of(tester.element(find.byType(VerseActionBar)))
        .hideCurrentSnackBar();
    await tester.pumpAndSettle();

    // Copy selected sentence -> closes action bar and copies text.
    await tester.tap(find.byKey(VerseActionBar.copyKey));
    await tester.pumpAndSettle();
    expect(copied, 'First sentence?');
    expect(find.byType(VerseActionBar), findsNothing);
  });
}

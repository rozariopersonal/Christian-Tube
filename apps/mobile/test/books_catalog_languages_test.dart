import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/books/models/book.dart';
import 'package:mobile/features/books/models/user_reading_progress.dart';
import 'package:mobile/features/books/screens/books_catalog_screen.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/features/books/services/book_subject_groups.dart';
import 'package:mobile/features/books/widgets/book_card.dart';
import 'package:mobile/features/books/widgets/book_subject_header.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Books extends ChangeNotifier implements BookService {
  String? downloadedLanguage;
  bool downloadRequested = false;

  @override
  String? get lastError => null;

  @override
  Future<bool> downloadAndInstall({String? language}) async {
    downloadRequested = true;
    downloadedLanguage = language;
    return false;
  }

  final entries = [
    Book.fromMap({'id': 'en', 'title': 'English Book', 'language': 'en', 'subject': 'Family'}),
    Book.fromMap({'id': 'ta', 'title': 'Tamil Book', 'language': 'ta', 'subject': 'Prayer'}),
    Book.fromMap({'id': 'de', 'title': 'German Book', 'language': 'de', 'subject': 'Teaching'}),
  ];

  @override
  Future<void> initialize() async {}
  @override
  Future<Set<String>> getInstalledBookIds() async => {};
  @override
  Future<List<UserReadingProgress>> getRecentProgress({int limit = 5}) async => [];
  @override
  Future<List<Book>> getBooks({String? query, String? subject, String? author, String? language}) async => entries;
  @override
  bool get isDownloading => false;
  @override
  bool isBookDownloading(String bookId) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('subject grid fits at $width dp with large text', (tester) async {
      SharedPreferences.setMockInitialValues({'books_catalog_view_by_subjects': false});
      tester.view.physicalSize = Size(width, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final settings = LibraryLanguagesController({'en', 'ta'});
      final books = _Books();
      addTearDown(settings.dispose);
      addTearDown(books.dispose);
      await tester.pumpWidget(MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(size: Size(width, 1000), textScaler: const TextScaler.linear(2)),
          child: BooksCatalogScreen(langController: settings, bookService: books),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.byType(BookSubjectHeader), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  }

  test('grouping uses one primary subject with category and default fallbacks', () {
    Book book(String id, String subject, List<String> categories) =>
        Book(id: id, title: id, author: '', subject: subject,
          categories: categories, description: '', coverFile: '',
          totalPages: 0, totalLines: 0, createdAt: '');
    final groups = groupBooksBySubject([
      book('a', ' Family ', ['Prayer', 'Family']),
      book('b', '', [' ', ' Prayer ']),
      book('c', '', []),
    ]);
    expect(groups.keys, ['Family', 'Prayer', 'Christian Living']);
    expect(groups.values.expand((books) => books).map((book) => book.id), ['a', 'b', 'c']);
  });

  testWidgets('subject grid and shelves preserve filtered, multi-category books',
      (tester) async {
    SharedPreferences.setMockInitialValues({'books_catalog_view_by_subjects': false});
    tester.view.physicalSize = const Size(440, 1100);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final settings = LibraryLanguagesController({'en', 'ta'});
    final books = _Books();
    books.entries[0] = Book.fromMap({
      'id': 'en', 'title': 'English Book', 'language': 'en',
      'subject': 'Family', 'categories': ['Prayer', 'Discipleship'],
    });
    addTearDown(settings.dispose);
    addTearDown(books.dispose);
    await tester.pumpWidget(MaterialApp(home: BooksCatalogScreen(
      langController: settings, bookService: books,
    )));
    await tester.pumpAndSettle();
    expect(find.byType(BookSubjectHeader), findsNWidgets(2));
    expect(find.text('Family'), findsOneWidget);
    expect(find.text('Prayer'), findsOneWidget);
    expect(find.byType(BookCard), findsNWidgets(2));
    await tester.tap(find.byTooltip('Show subject shelves'));
    await tester.pumpAndSettle();
    expect(find.byType(BookSubjectHeader), findsNWidgets(2));
    expect(find.byType(BookCard), findsNWidgets(2));
    await tester.enterText(find.byType(TextField), 'Discipleship');
    await tester.pumpAndSettle();
    expect(find.text('Family'), findsOneWidget);
    expect(find.text('Prayer'), findsNothing);
    expect(find.byType(BookCard), findsOneWidget);
    await tester.tap(find.byTooltip('Show subject grid'));
    await tester.pumpAndSettle();
    expect(find.byType(BookCard), findsOneWidget);
    await tester.tap(find.byTooltip('Clear text'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('library-language-ta')));
    await tester.pumpAndSettle();
    expect(find.text('Family'), findsNothing);
    expect(find.text('Prayer'), findsOneWidget);
  });

  testWidgets('Books keeps subject shelves and toolbar while local chips refine settings', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(440, 1100);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final settings = LibraryLanguagesController({'en', 'ta'});
    final books = _Books();
    addTearDown(settings.dispose);
    addTearDown(books.dispose);

    await tester.pumpWidget(MaterialApp(home: BooksCatalogScreen(
      langController: settings, bookService: books,
    )));
    await tester.pumpAndSettle();

    expect(find.byTooltip('Offline Downloads & Commentaries'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);
    expect(find.text('Family'), findsOneWidget);
    expect(find.text('Prayer'), findsOneWidget);
    expect(find.byType(AppChoiceChip), findsNWidgets(2));
    expect(find.widgetWithText(ChoiceChip, 'Family'), findsNothing);
    expect(find.byKey(const ValueKey('library-language-de')), findsNothing);

    final tamilChip = find.byKey(const ValueKey('library-language-ta'));
    await tester.tap(tamilChip);
    await tester.pumpAndSettle();
    expect(settings.state.selectedLanguages, {'en', 'ta'});
    expect(find.text('Family'), findsNothing);
    expect(find.text('Prayer'), findsOneWidget);
    await tester.ensureVisible(find.byType(BookCard).first);
    await tester.pumpAndSettle();
    await tester.longPress(find.byType(BookCard).first);
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Download Book ('));
    await tester.pumpAndSettle();
    expect(find.text('Download All Tamil Books'), findsOneWidget);
    await tester.tap(find.text('Download All Tamil Books'));
    await tester.pumpAndSettle();
    expect(books.downloadRequested, isTrue);
    expect(books.downloadedLanguage, 'ta');
    await tester.tap(tamilChip);
    await tester.pumpAndSettle();
    expect(find.text('Family'), findsOneWidget);

    await tester.runAsync(() => settings.selectLanguages({'All'}));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('library-language-de')), findsOneWidget);
    expect(find.text('Teaching'), findsOneWidget);
  });
}

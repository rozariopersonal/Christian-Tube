import 'dart:io';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:mobile/features/bible/screens/bible_screen.dart';
import 'package:mobile/features/bible/screens/verse_study_screen.dart';
import 'package:mobile/features/bible/widgets/verse_concept_card.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/features/bible/widgets/verse_text.dart';
import 'package:mobile/features/bible/widgets/book_chapter_selector.dart';
import 'package:mobile/features/bible/models/verse_concept.dart';
import 'package:mobile/features/bible/models/bible_verse.dart';
import 'package:mobile/features/bible/services/bible_bookmark_service.dart';
import 'package:mobile/shared/adapters/web_note_data_adapter.dart';
import 'package:mobile/shared/services/note_service.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mobile/features/engines/scripture/services/book_name_service.dart';
import 'package:mobile/features/engines/scripture/services/local_bible_service.dart';
import 'package:mobile/features/engines/scripture/services/online_bible_service.dart';

class _EmptyBibleChapterAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture,
  ) async => ResponseBody.fromString('{"verses":[]}', 200, headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  });

  @override
  void close({bool force = false}) {}
}

Widget wrapWithApp(Widget child) {
  return MaterialApp(
    theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
    home: child,
  );
}

void main() {
  late Directory tempDir;

  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    SharedPreferences.setMockInitialValues({});
    await BookNameService().ensureLoaded();
  });

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('bible_ui_test_');
    LocalBibleService.overrideDbPath = p.join(tempDir.path, 'bible.db');
    await LocalBibleService.resetForTest();

    final service = LocalBibleService();
    await service.initialize();
    await service.registerInstalledVersion(
      id: 'WEB',
      name: 'World English Bible',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '1 MB',
    );
    await service.insertVerses('WEB', [
      for (final chapter in [3, 4])
        for (var v = 1; v <= 10; v++)
        {
          'bookNumber': 43,
          'bookName': 'John',
          'chapter': chapter,
          'verse': v,
          'text': 'For God so loved the world in verse $v of John $chapter.',
        },
    ]);
  });

  tearDown(() async {
    LocalBibleService.overrideDbPath = null;
    await LocalBibleService.resetForTest();
    try {
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    } catch (_) {}
  });

  testWidgets('BibleScreen renders without overflow at 320dp viewport', (tester) async {
    tester.view.physicalSize = const Size(320 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      wrapWithApp(
        const BibleScreen(
          initialVersionId: 'WEB',
          initialBook: 'John',
          initialChapter: 3,
          saveProgress: false,
        ),
      ),
    );

    for (var i = 0; i < 30; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pump(const Duration(milliseconds: 100));
    }

    await tester.pump(const Duration(seconds: 15));

    expect(tester.takeException(), isNull);
    expect(find.byType(AppBar), findsOneWidget);
    expect(find.byTooltip('Previous chapter'), findsOneWidget);
    expect(find.byTooltip('Next chapter'), findsOneWidget);
  });

  testWidgets('Multi-verse selection displays single VerseActionBar and deselects cleanly', (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );

    await tester.runAsync(() async {
      await controller.init();
    });

    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    expect(find.byType(VerseActionBar), findsNothing);

    // Tap verse 2 (sits below top >= 68, so the action bar floats above it).
    final v2Finder = find.byWidgetPredicate(
      (w) => w is VerseText && w.verse.number == 2,
    );
    final v3Finder = find.byWidgetPredicate(
      (w) => w is VerseText && w.verse.number == 3,
    );
    expect(v2Finder, findsOneWidget);
    await tester.tap(v2Finder, warnIfMissed: false);
    await tester.pumpAndSettle();

    expect(find.byType(VerseActionBar), findsOneWidget);
    // Chapter navigator remains visible at the bottom while verses are selected.
    expect(find.byTooltip('Previous chapter'), findsOneWidget);
    expect(find.byTooltip('Next chapter'), findsOneWidget);
    expect(controller.state.selectedVerses, {2});

    // Tap verse 3 to multi-select.
    await tester.tap(v3Finder);
    await tester.pumpAndSettle();
    expect(controller.state.selectedVerses, {2, 3});
    expect(find.byType(VerseActionBar), findsOneWidget);

    // Deselect verses by tapping them
    await tester.tap(v3Finder);
    await tester.pumpAndSettle();
    expect(controller.state.selectedVerses, {2});
    await tester.tap(v2Finder);
    await tester.pumpAndSettle();

    expect(find.byType(VerseActionBar), findsNothing);
    expect(find.byTooltip('Previous chapter'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });

  testWidgets('Reader keeps the first chapter selected when tapping a verse in the next chapter',
      (tester) async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    await tester.runAsync(controller.init);
    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    Finder verseTwo(int chapter) => find.byWidgetPredicate(
          (widget) => widget is VerseText &&
              widget.chapter == chapter &&
              widget.verse.number == 2,
        ).hitTestable();

    await tester.tap(verseTwo(3));
    await tester.pumpAndSettle();
    expect(tester.widget<VerseText>(verseTwo(3)).isSelected, isTrue);

    await tester.runAsync(controller.fetchNextChapter);
    await tester.pumpAndSettle();
    expect(tester.widget<VerseText>(verseTwo(4)).isSelected, isFalse);
    await tester.tap(verseTwo(4));
    await tester.pumpAndSettle();

    final bar = tester.widget<VerseActionBar>(find.byType(VerseActionBar));
    expect(bar.selectedCount, 2);
    expect(bar.verseReferenceLabel, 'John 3:2; John 4:2');
    expect(tester.widget<VerseText>(verseTwo(4)).isSelected, isTrue);

    await tester.runAsync(controller.fetchPrevChapter);
    await tester.pumpAndSettle();
    expect(tester.widget<VerseText>(verseTwo(3)).isSelected, isTrue);
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });

  testWidgets('Cross-chapter actions keep the selected chapter and verse keys',
      (tester) async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
    NoteService.overrideAdapter = WebNoteDataAdapter();
    await tester.runAsync(NoteService.resetForTest);
    addTearDown(() async {
      NoteService.overrideAdapter = null;
      await NoteService.resetForTest();
      SharedPreferences.setMockInitialValues({});
    });

    final messenger = tester.binding.defaultBinaryMessenger;
    const shareChannel = MethodChannel('dev.fluttercommunity.plus/share');
    const aiChannel = MethodChannel('org.rozario.christiantube/custom_tabs');
    String? copied;
    String? shared;
    String? prompt;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied = (call.arguments as Map)['text'] as String;
      }
      return null;
    });
    messenger.setMockMethodCallHandler(shareChannel, (call) async {
      shared = (call.arguments as Map)['text'] as String;
      return 'shared';
    });
    messenger.setMockMethodCallHandler(aiChannel, (call) async {
      final url = (call.arguments as Map)['url'] as String;
      prompt = Uri.parse(url).queryParameters['q'];
      return true;
    });
    addTearDown(() {
      messenger.setMockMethodCallHandler(SystemChannels.platform, null);
      messenger.setMockMethodCallHandler(shareChannel, null);
      messenger.setMockMethodCallHandler(aiChannel, null);
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await tester.runAsync(controller.init);
    await tester.runAsync(controller.fetchNextChapter);
    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    Future<VerseActionBar> selectBoth() async {
      controller.toggleVerseSelection(2, book: 'John', chapter: 4);
      controller.toggleVerseSelection(2, book: 'John', chapter: 3);
      await tester.pumpAndSettle();
      return tester.widget<VerseActionBar>(find.byType(VerseActionBar));
    }

    var bar = await selectBoth();
    bar.onAskAi!();
    await tester.pumpAndSettle();
    expect(prompt, contains('John 3:2; John 4:2'));
    expect(prompt, isNot(contains('For God so loved')));

    bar.onSaveNote!('Note about the first passage');
    await tester.pumpAndSettle();
    expect((await controller.getNoteForVerse(2, book: 'John', chapter: 3))?.text,
        'Note about the first passage');
    expect(await controller.getNoteForVerse(2, book: 'John', chapter: 4), isNull);

    bar.onCopy();
    await tester.pumpAndSettle();
    expect(copied, allOf(contains('[John 3:2]'), contains('[John 4:2]')));
    expect(controller.state.selection, isEmpty);

    bar = await selectBoth();
    bar.onShare();
    await tester.pumpAndSettle();
    expect(shared, allOf(contains('[John 3:2]'), contains('[John 4:2]')));
    expect(controller.state.selection, isEmpty);

    bar = await selectBoth();
    bar.onBookmark!();
    await tester.pumpAndSettle();
    final store = BibleBookmarkService();
    expect(await store.isBookmarked('WEB', 'John', 3, 2), isTrue);
    expect(await store.isBookmarked('WEB', 'John', 4, 2), isTrue);
    expect(await store.isBookmarked('WEB', 'John', 4, 3), isFalse);

    bar = await selectBoth();
    expect(bar.isBookmarked, isTrue);
    bar.onBookmark!();
    await tester.pumpAndSettle();
    expect(await store.loadBookmarks(), isEmpty);
    await tester.pumpWidget(const SizedBox.shrink());
    // A scroll-triggered highlight load may still hold an sqflite lock.
    await tester.runAsync(() => LocalBibleService().loadHighlights());
    await tester.pumpAndSettle();
  });

  testWidgets('Study button opens the selected verse on its own route and Back preserves selection',
      (tester) async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    await tester.runAsync(controller.init);
    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();
    controller.toggleVerseSelection(3);
    await tester.pumpAndSettle();
    expect(find.byType(VerseStudyScreen), findsNothing);

    await tester.tap(find.byKey(VerseActionBar.studyKey));
    // Study loads asynchronously; its loading indicator intentionally animates.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    final study = tester.widget<VerseStudyScreen>(find.byType(VerseStudyScreen));
    expect(study.bookNumber, 43);
    expect(study.chapterNumber, 3);
    expect(study.verseNumber, 3);
    expect(study.verseText, contains('verse 3 of John 3'));
    expect(find.text('Study (John 3:3)'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(VerseStudyScreen), findsNothing);
    expect(controller.state.selectedVerses, {3});
    expect(find.byKey(VerseActionBar.studyKey).hitTestable(), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });

  testWidgets('VerseConceptCard renders at 320dp and detects Hebrew RTL vs Greek LTR', (tester) async {
    tester.view.physicalSize = const Size(320 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final greekConcept = VerseConcept(
      lemma: 'ἀγάπη',
      conceptId: 'agape',
      conceptName: 'Agape Love',
      definition: 'Unconditional, sacrificial love.',
      biblicalMeaning: 'Divine love.',
      historicalContext: 'Greco-Roman world.',
      culturalContext: 'Early church.',
      citations: [],
      originalLanguage: OriginalLanguage(
        lemma: 'ἀγάπη',
        transliteration: 'agapē',
        strongs: 'G26',
        lexicalMeaning: 'love',
      ),
    );

    final hebrewConcept = VerseConcept(
      lemma: 'בְּרֵאשִׁית',
      conceptId: 'bereshit',
      conceptName: 'Beginning',
      definition: 'In the beginning.',
      biblicalMeaning: 'Creation.',
      historicalContext: 'Ancient Near East.',
      culturalContext: 'Hebrew cosmology.',
      citations: [],
      originalLanguage: OriginalLanguage(
        lemma: 'בְּרֵאשִׁית',
        transliteration: 'bereshit',
        strongs: 'H7225',
        lexicalMeaning: 'first / beginning',
      ),
    );

    await tester.pumpWidget(
      wrapWithApp(
        Scaffold(
          body: SingleChildScrollView(
            child: Column(
              children: [
                VerseConceptCard(concept: greekConcept),
                VerseConceptCard(concept: hebrewConcept),
              ],
            ),
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    final textFinders = find.byType(Text);
    expect(textFinders, findsWidgets);

    // Verify Greek text has LTR direction
    final greekTextWidget = tester.widget<Text>(find.text('ἀγάπη'));
    expect(greekTextWidget.textDirection, TextDirection.ltr);

    // Verify Hebrew text has RTL direction
    final hebrewTextWidget = tester.widget<Text>(find.text('בְּרֵאשִׁית'));
    expect(hebrewTextWidget.textDirection, TextDirection.rtl);
  });

  testWidgets('BookChapterSelector adapts to screen width with MaxCrossAxisExtent', (tester) async {
    tester.view.physicalSize = const Size(320 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      wrapWithApp(
        BookChapterSelector(
          currentBook: 'John',
          currentChapter: 3,
          onSelection: (book, chapter, verse) {},
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('BOOKS'), findsOneWidget);
    expect(find.text('CHAPTERS'), findsOneWidget);
    expect(find.text('VERSES'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('BookChapterSelector picks book, chapter, then verse', (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    String? selectedBook;
    int? selectedChapter;
    int? selectedVerse;
    await tester.pumpWidget(
      wrapWithApp(
        BookChapterSelector(
          currentBook: 'John',
          currentChapter: 3,
          currentVerse: 16,
          loadVerses: (book, chapter) async => [
            for (var v = 1; v <= 50; v++)
              BibleVerse(number: v, text: 'Verse $v of $book $chapter'),
          ],
          onSelection: (book, chapter, verse) {
            selectedBook = book;
            selectedChapter = chapter;
            selectedVerse = verse;
          },
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Books tab: pick John, which advances to the chapters tab.
    await tester.tap(find.text('John'));
    await tester.pumpAndSettle();

    // Chapters tab: pick chapter 3, which loads verses and advances.
    await tester.tap(find.text('3'));
    await tester.pumpAndSettle();

    // Verses tab: the grid filled with verse numbers; tap verse 16.
    expect(find.text('VERSES'), findsOneWidget);
    await tester.tap(find.text('16'));
    await tester.pumpAndSettle();

    expect(selectedBook, 'John');
    expect(selectedChapter, 3);
    expect(selectedVerse, 16);
    expect(tester.takeException(), isNull);
  });

  String? firstVerseFontFamily(WidgetTester tester) {
    final verses = find.byType(VerseText);
    if (verses.evaluate().isEmpty) return null;
    for (final e in verses.evaluate()) {
      final texts = find.descendant(
        of: find.byWidget(e.widget),
        matching: find.byType(Text),
      );
      for (final te in texts.evaluate()) {
        final w = te.widget as Text;
        final span = w.textSpan;
        if (span is TextSpan) {
          for (final child in span.children ?? const <InlineSpan>[]) {
            if (child is TextSpan && child.style?.fontFamily != null) {
              return child.style!.fontFamily;
            }
          }
          if (span.style?.fontFamily != null) return span.style!.fontFamily;
        }
      }
    }
    return null;
  }

  testWidgets('changing appearance.fontFamily live-updates rendered verses',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await tester.runAsync(() async {
      await controller.init();
    });

    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    final before = firstVerseFontFamily(tester);
    expect(before, isNotNull, reason: 'no verse text rendered to probe');

    controller.appearance.fontFamily = 'Cinzel';
    await tester.pump(const Duration(milliseconds: 50));

    final after = firstVerseFontFamily(tester);
    expect(after, 'Cinzel',
        reason: 'font did NOT live-update (before=$before after=$after)');
  });

  testWidgets('selecting a cached Typography font live-updates verses',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 900 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    // Seed a real local font cache instead of depending on a CDN. The test
    // checks family selection and repainting, not the font file's glyphs.
    const pathProvider = MethodChannel('plugins.flutter.io/path_provider');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(
      pathProvider,
      (call) async => call.method == 'getApplicationSupportDirectory'
          ? tempDir.path
          : null,
    );
    addTearDown(() => messenger.setMockMethodCallHandler(pathProvider, null));
    final fonts = ReaderFontsService.instance;
    await tester.runAsync(() async {
      final asset = await rootBundle.load('fonts/MaterialIcons-Regular.otf');
      final cacheFile = File(p.join(tempDir.path, 'reader_fonts', 'Outfit.ttf'));
      await cacheFile.create(recursive: true);
      await cacheFile.writeAsBytes(
        asset.buffer.asUint8List(asset.offsetInBytes, asset.lengthInBytes),
      );
      expect(await fonts.ensureResolved('Outfit', 'en'), isTrue);
    });
    addTearDown(() => fonts.deleteFont('Outfit'));

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await tester.runAsync(() async {
      await controller.init();
    });

    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    final chipTap = find.byTooltip('Appearance Settings');
    expect(chipTap, findsOneWidget, reason: 'appearance button not found');
    await tester.tap(chipTap);
    await tester.pumpAndSettle();

    expect(find.text('Font Family'), findsOneWidget,
        reason: 'appearance sheet did not open');

    await tester.tap(find.text('Font Family'));
    await tester.pumpAndSettle();

    await tester.dragUntilVisible(
      find.text('Outfit'),
      find.byType(ListView).last,
      const Offset(0, -120),
    );
    await tester.pumpAndSettle();
    expect(find.text('Outfit'), findsWidgets,
        reason: 'Outfit font not found in the sheet');

    expect(firstVerseFontFamily(tester), isNot('Outfit'));
    final outfitRow = find.byKey(const ValueKey('typography-font-Outfit'));
    await tester.ensureVisible(outfitRow);
    await tester.pumpAndSettle();
    expect(outfitRow.hitTestable(), findsOneWidget);
    await tester.tap(outfitRow);
    await tester.pumpAndSettle();

    final after = firstVerseFontFamily(tester);
    expect(after, 'Outfit',
        reason: 'tapping the Outfit row did NOT live-update the verses');
  });

  testWidgets('VerseText displays combined verseSpan like 9-11 without highlight box when not highlighted', (tester) async {
    final verse = BibleVerse(
      number: 9,
      endNumber: 11,
      verseSpan: '9-11',
      text: 'You, however, are not in the realm of the flesh...',
    );

    await tester.pumpWidget(
      wrapWithApp(
        Scaffold(
          body: VerseText(
            verse: verse,
            isSelected: false,
            isHighlighted: false,
            appearance: ReaderAppearance(),
          ),
        ),
      ),
    );

    expect(find.textContaining('9-11'), findsOneWidget);
    // When not highlighted, verse number is rendered in TextSpan without Container box
    expect(find.byType(Container), findsNothing);
  });

  testWidgets('VerseText renders darker box container for verse number when highlighted', (tester) async {
    final verse = BibleVerse(
      number: 9,
      endNumber: 11,
      verseSpan: '9-11',
      text: 'You, however, are not in the realm of the flesh...',
    );

    await tester.pumpWidget(
      wrapWithApp(
        Scaffold(
          body: VerseText(
            verse: verse,
            isSelected: false,
            isHighlighted: false,
            highlightColorIndex: 0,
            appearance: ReaderAppearance(),
          ),
        ),
      ),
    );

    expect(find.text('9-11'), findsOneWidget);
    expect(find.byType(Container), findsWidgets);
  });

  testWidgets(
      'empty chapter state shows Retry for online version (NASB) instead of Re-download Tamil Bible',
      (tester) async {
    OnlineBibleService.clearRateLimitStateForTest();
    final previous = OnlineBibleService.swapHttpClientAdapter(_EmptyBibleChapterAdapter());
    addTearDown(() {
      OnlineBibleService.swapHttpClientAdapter(previous);
      OnlineBibleService.clearRateLimitStateForTest();
    });
    final controller = BibleController(
      initialVersionId: 'NASB',
      initialBook: 'John',
      initialChapter: 21,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await tester.runAsync(() async {
      await controller.init();
    });

    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    expect(find.text('Could not load John 21.'), findsOneWidget);
    expect(
      find.text(
          'Check your internet connection and try again.'),
      findsOneWidget,
    );
    expect(find.text('Retry chapter'), findsOneWidget);
    expect(find.text('Re-download Tamil Bible'), findsNothing);
  });

  testWidgets('BibleAppBar omits 3-dot menu, bookmarks, and fullscreen',
      (tester) async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: null,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await tester.runAsync(() async {
      await controller.init();
    });

    await tester.pumpWidget(wrapWithApp(BibleScreen(controller: controller)));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.more_vert), findsNothing);
    expect(find.byIcon(Icons.fullscreen_rounded), findsNothing);
    expect(find.byTooltip('Search Bible'), findsOneWidget);
    expect(find.byTooltip('Appearance Settings'), findsOneWidget);
  });
}

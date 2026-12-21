import 'package:dio/dio.dart';
import 'package:mobile/features/engines/scripture/adapters/sqlite_bible_data_adapter.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:scrollable_positioned_list/scrollable_positioned_list.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:mobile/features/bible/screens/bible_screen.dart';
import 'package:mobile/features/bible/widgets/book_chapter_selector.dart';
import 'package:mobile/features/bible/widgets/verse_text.dart';
import 'package:mobile/features/engines/scripture/services/book_name_service.dart';
import 'package:mobile/features/engines/scripture/services/local_bible_service.dart';

void main() {
  late Directory tempDir;

  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    SharedPreferences.setMockInitialValues({});
    await BookNameService().ensureLoaded();
  });

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('bible_scroll_test_');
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
      for (var v = 1; v <= 30; v++)
        {
          'bookNumber': 43,
          'bookName': 'John',
          'chapter': 3,
          'verse': v,
          'text':
              'Verse text for John 3:$v with multiple words to ensure it takes up significant vertical height in the list view so scrolling is measurable.',
        },
      for (var v = 1; v <= 30; v++)
        {
          'bookNumber': 43,
          'bookName': 'John',
          'chapter': 4,
          'verse': v,
          'text':
              'Verse text for John 4:$v with multiple words to ensure it takes up significant vertical height in the list view so scrolling is measurable.',
        },
    ]);
    await service.registerInstalledVersion(
      id: 'TAOBVSI',
      name: 'Tamil Old Version',
      language: 'Tamil',
      languageCode: 'ta',
      sizeDisplay: '1.5 MB',
    );
    await service.insertVerses('TAOBVSI', [
      for (var v = 1; v <= 30; v++)
        {
          'bookNumber': 43,
          'bookName': 'John',
          'chapter': 3,
          'verse': v,
          'text': 'யோவான் 3:$v தமிழ் வசனம் சோதனைக்காக எழுதப்பட்டது.',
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

  testWidgets(
      'BibleScreen with initialVerse scrolls to and highlights the target verse',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: const BibleScreen(
          initialVersionId: 'WEB',
          initialBook: 'John',
          initialChapter: 3,
          initialVerse: 16,
          saveProgress: false,
        ),
      ),
    );

    // Pump frames to let async initialization complete
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }

    // Allow scroll-to-verse transition to complete.
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    // Fast forward past highlight timer (5s) and sqflite lock timer (10s)
    await tester.pump(const Duration(seconds: 12));

    // The target verse must be visible on screen (its item built), and
    // verse 1 must have scrolled out of view.
    final verse16 = find.textContaining('John 3:16');
    expect(verse16, findsOneWidget);
    final verse1 = find.textContaining('John 3:1 ');
    expect(verse1, findsNothing);
    final bodyRect = tester.getRect(
      find.byType(ScrollablePositionedList),
    );
    final verse16Rect = tester.getRect(verse16);
    expect(verse16Rect.top, greaterThanOrEqualTo(bodyRect.top));
    expect(verse16Rect.bottom, lessThanOrEqualTo(bodyRect.bottom + 1));
  });

  testWidgets(
      'Selecting a verse in the book/chapter/verse selector scrolls to and highlights it',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 1,
      saveProgress: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: BibleScreen(controller: controller),
      ),
    );
    controller.init();

    // Let the chapter finish loading.
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pump(const Duration(milliseconds: 500));

    final scrollable =
        tester.state<ScrollableState>(find.byType(Scrollable).first);
    // Reader starts near the very top at verse 1.
    expect(scrollable.position.pixels, lessThan(100));

    // Open the book/chapter/verse selector from the bottom chapter nav.
    await tester.tap(find.bySemanticsLabel(RegExp('Book and chapter selector')));
    await tester.pumpAndSettle();

    // BOOKS tab → pick current book John → advances to CHAPTERS.
    await tester.tap(find.text('John'));
    await tester.pumpAndSettle();

    // CHAPTERS tab → pick chapter 3 → loads verses, advances to VERSES.
    await tester.tap(
      find.descendant(
        of: find.byType(BookChapterSelector),
        matching: find.text('3'),
      ),
    );
    await tester.pump(const Duration(milliseconds: 350));

    // Let the on-demand verse preview load from sqlite.
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // VERSES tab → pick verse 20 (mid-chapter) forces the list to scroll.
    await tester.ensureVisible(find.text('20'));
    await tester.tap(find.text('20'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 600));

    // The reader jumped from verse 1 down to verse 20, which must now be
    // visible on screen while verse 1 scrolled away.
    final verse20 = find.textContaining('John 3:20');
    expect(verse20, findsOneWidget);
    expect(find.textContaining('John 3:1 '), findsNothing);
    final bodyRect = tester.getRect(
      find.byType(ScrollablePositionedList),
    );
    final verse20Rect = tester.getRect(verse20);
    expect(verse20Rect.top, greaterThanOrEqualTo(bodyRect.top));
    expect(verse20Rect.bottom, lessThanOrEqualTo(bodyRect.bottom + 1));

    // ...and the verse was highlighted.
    expect(controller.state.currentBook, 'John');
    expect(controller.state.currentChapter, 3);
    expect(controller.state.highlightedVerse, 20);

    // Fast forward past the highlight timer.
    await tester.pump(const Duration(seconds: 12));
  });

  testWidgets(
      'Bible reader renders Chapter header and Next button moves to next chapter',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 1,
      saveProgress: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: BibleScreen(controller: controller),
      ),
    );
    controller.init();

    // Let the chapter finish loading.
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // Verify YouVersion drop-cap chapter 3 and bottom nav label are rendered.
    expect(find.text('3'), findsOneWidget);
    expect(find.text('John 3'), findsOneWidget);

    // Tap Next chapter button.
    final nextBtn = find.bySemanticsLabel('Next chapter');
    expect(nextBtn, findsOneWidget);
    await tester.tap(nextBtn);
    await tester.pump();

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // Verify reader moved to Chapter 4.
    expect(controller.state.currentChapter, 4);
    expect(find.text('4'), findsOneWidget);
    expect(find.text('John 4'), findsOneWidget);
  });

  testWidgets('switching translations keeps the visible passage in a whole-Bible list',
      (tester) async {
    late BibleController controller;
    await tester.runAsync(() async {
      final service = LocalBibleService();
      for (final version in ['WEB', 'TAOBVSI']) {
        final existing = [
          ...await service.getChapter(version, 'John', 3),
          if (version == 'WEB') ...await service.getChapter(version, 'John', 4),
        ];
        await service.insertVerses(version, [
          ...existing,
          for (var v = 1; v <= 31; v++)
            {
              'bookNumber': 1,
              'bookName': 'Genesis',
              'chapter': 1,
              'verse': v,
              'text': 'Genesis $v in $version',
            },
        ]);
      }
      controller = BibleController(
        initialVersionId: 'WEB',
        initialBook: 'John',
        initialChapter: 3,
        initialVerse: 16,
        saveProgress: false,
      );
      await controller.init();
    });
    addTearDown(controller.dispose);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: BibleScreen(controller: controller),
    ));
    await tester.pumpAndSettle();
    await tester.pump();
    expect(controller.currentBook, 'John');
    expect(controller.currentChapter, 3);
    final visibleVerse = controller.currentVerse;
    expect(visibleVerse, inInclusiveRange(15, 16));

    await tester.runAsync(() => controller.selectVersionById('TAOBVSI'));
    await tester.pumpAndSettle();
    await tester.pump();
    expect(controller.selectedVersion?.shortname, 'TAOBVSI');
    expect(controller.currentBook, 'John');
    expect(controller.currentChapter, 3);
    expect(controller.currentVerse, visibleVerse);
    final verse = find.byWidgetPredicate((w) => w is VerseText &&
        w.verse.number == visibleVerse && w.verse.versionLabel == 'TAOBVSI');
    expect(verse, findsOneWidget);
    expect(tester.getRect(verse).overlaps(
        tester.getRect(find.byType(ScrollablePositionedList))), isTrue);
    await tester.runAsync(() => controller.selectVersionById('WEB'));
    await tester.pumpAndSettle();
    expect(controller.currentBook, 'John');
    expect(controller.currentChapter, 3);
    expect(controller.currentVerse, visibleVerse);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 12));
  });

  test('a verse in a combined passage resolves to its visible row', () async {
    final service = LocalBibleService();
    final rows = await service.getChapter('TAOBVSI', 'John', 3);
    await service.insertVerses('TAOBVSI', [
      for (final row in rows)
        {
          ...row,
          if (row['verse'] == 15 || row['verse'] == 16) 'text': 'Combined passage',
        },
    ]);
    final controller = BibleController(
      initialVersionId: 'TAOBVSI',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 16,
      saveProgress: false,
    );
    addTearDown(controller.dispose);
    await controller.init();

    final index = controller.state.index!;
    expect(controller.readerRowFor('John', 3, 16),
        index.globalRowFor(bookNumber: 43, chapter: 3, verse: 15));
  });

  test('switching versions preserves selected references and replaces their text', () async {
    final service = LocalBibleService();
    await service.insertVerses('TAOBVSI', [
      for (var v = 1; v <= 30; v++)
        {'bookNumber': 43, 'bookName': 'John', 'chapter': 3, 'verse': v, 'text': 'யோவான் 3:$v தமிழ்'},
      {'bookNumber': 43, 'bookName': 'John', 'chapter': 4, 'verse': 1, 'text': 'Tamil fourth chapter'},
    ]);
    final controller = BibleController(
      initialVersionId: 'WEB', initialBook: 'John', initialChapter: 3, initialVerse: null, saveProgress: false,
    );
    addTearDown(controller.dispose);
    await controller.init();
    controller.toggleVerseSelection(2, book: 'John', chapter: 3);
    controller.toggleVerseSelection(3, book: 'John', chapter: 3);
    controller.toggleVerseSelection(1, book: 'John', chapter: 4);
    await controller.selectVersionById('TAOBVSI');
    expect(controller.selectedVersion?.shortname, 'TAOBVSI', reason: controller.versionSwitchError);
    expect(controller.state.selection.keys.map((v) => (v.chapter, v.number)),
        [(3, 2), (3, 3), (4, 1)]);
    expect(controller.state.selectedText(), contains('யோவான் 3:2'));
    expect(controller.state.selectedText(), contains('Tamil fourth chapter'));
    await controller.selectVersionById('WEB');
    expect(controller.state.selection.length, 3);
    expect(controller.state.selectedText(), contains('Verse text for John 3:2'));
    controller.clearSelection();
    expect(controller.state.selection, isEmpty);
  });

  test('unavailable chapter keeps the translation and text already open', () async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 4,
      initialVerse: null,
      saveProgress: true,
    );
    addTearDown(controller.dispose);
    await controller.init();

    final previous = controller.state.verses.first.text;
    controller.toggleVerseSelection(2);
    final selection = controller.state.selection;
    await controller.selectVersionById('TAOBVSI');

    expect(controller.selectedVersion?.shortname, 'WEB');
    expect(controller.state.verses.first.text, previous);
    expect(controller.state.selection, equals(selection));
    expect(controller.versionSwitchError, contains('Tamil'));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getKeys().where((key) => key.startsWith('bible_reader_selection_')), isEmpty);
  });

  test('Read Online can fetch a chapter absent from an installed copy', () async {
    var requests = 0;
    final dio = Dio()..interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) {
        requests++;
        handler.resolve(Response<dynamic>(
          requestOptions: options,
          statusCode: 200,
          data: [{'verse': 1, 'text': 'Chapter from the mirror'}],
        ));
      },
    ));
    final adapter = SqliteBibleDataAdapter(
      overrideDbPath: p.join(tempDir.path, 'bible.db'),
      chapterClientForTesting: dio,
    );
    addTearDown(adapter.close);
    await adapter.initialize();

    expect(await adapter.getChapter('TAOBVSI', 'John', 4), isEmpty);
    expect(requests, 0);
    final rows = await adapter.getChapter(
      'TAOBVSI', 'John', 4, allowMissingChapterStream: true,
    );
    expect(rows.single['text'], 'Chapter from the mirror');
    expect(requests, 1);
  });

  BibleDownloadManager pendingKjvDownload(
    Completer<void> started,
    Completer<void> finish,
  ) {
    return BibleDownloadManager.forTesting(() => Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) async {
          if (!started.isCompleted) started.complete();
          await finish.future;
          handler.resolve(Response<List<int>>(
            requestOptions: options,
            statusCode: 200,
            data: utf8.encode(
              '{"books":[{"b":43,"n":"John","ch":[[],[],["Prepared KJV passage"]]}]}',
            ),
          ));
        },
      )));
  }

  testWidgets('a delayed switch shows progress without blanking the passage and saves the new edition',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    late Completer<void> started;
    late Completer<void> finish;
    late BibleController controller;
    // Keep the network fixture and its futures out of the widget fake clock.
    await tester.runAsync(() async {
      started = Completer<void>.sync();
      finish = Completer<void>.sync();
      controller = BibleController(
        initialVersionId: 'WEB',
        initialBook: 'John',
        initialChapter: 3,
        initialVerse: 1,
        saveProgress: true,
        downloads: pendingKjvDownload(started, finish),
      );
      await controller.init();
    });
    addTearDown(controller.dispose);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: BibleScreen(controller: controller),
    ));
    await tester.pumpAndSettle();

    final oldVerse = controller.state.verses.first.text;
    late Future<void> switching;
    await tester.runAsync(() async {
      switching = controller.selectVersionById('KJV');
      await started.future.timeout(const Duration(seconds: 5));
    });
    await tester.pump();
    expect(controller.selectedVersion?.shortname, 'WEB');
    expect(find.byWidgetPredicate((w) => w is VerseText && w.verse.text == oldVerse), findsWidgets);
    expect(find.textContaining('Opening '), findsOneWidget);
    expect(find.byType(LinearProgressIndicator), findsWidgets);

    await tester.runAsync(() async {
      finish.complete();
      await switching.timeout(const Duration(seconds: 10));
      // Selecting the currently open version is an idempotent no-op.
      await controller.selectVersionById('KJV');
    });
    await tester.pumpAndSettle();
    expect(controller.currentBook, 'John');
    expect(controller.currentChapter, 3);
    expect(controller.selectedVersion?.shortname, 'KJV');
    expect(find.byWidgetPredicate((w) => w is VerseText && w.verse.text == 'Prepared KJV passage'), findsOneWidget);
    expect(find.textContaining('Opening '), findsNothing);

    final prefs = await SharedPreferences.getInstance();
    final selectionKey = prefs.getKeys()
        .singleWhere((key) => key.startsWith('bible_reader_selection_'));
    expect(prefs.getString(selectionKey), 'KJV');
  });

  test('a delayed switch does not pull the reader away from a newly opened chapter',
      () async {
    final started = Completer<void>();
    final finish = Completer<void>();
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 1,
      saveProgress: false,
      downloads: pendingKjvDownload(started, finish),
    );
    addTearDown(controller.dispose);
    await controller.init();

    final switching = controller.selectVersionById('KJV');
    await started.future;
    await controller.fetchNextChapter();
    finish.complete();
    await switching;

    expect(controller.currentChapter, 4);
    expect(controller.selectedVersion?.shortname, 'WEB');
    expect(controller.preparingVersion, isNull);
    expect(controller.state.verses.first.text, contains('John 4:1'));
  });

  testWidgets('Switching version changes chapter title to version language and loads verses', (tester) async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 1,
      saveProgress: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: BibleScreen(controller: controller),
      ),
    );
    controller.init();

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // In English (WEB), bottom nav displays 'John 3' and drop-cap '3'
    expect(find.text('John 3'), findsOneWidget);
    expect(find.text('3'), findsWidgets);

    // Switch version to Tamil (TAOBVSI)
    final tamilVersion = controller.versions.firstWhere((v) => v.shortname == 'TAOBVSI');
    await tester.runAsync(() async {
      await controller.selectVersion(tamilVersion);
    });

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // Verify chapter title and book name updated to Tamil
    expect(controller.displayChapterTitle(3), 'அதிகாரம் 3');
    expect(find.text('${controller.displayBookName('John')} 3'), findsOneWidget);

    // Verify Tamil verses rendered and not stuck on loader
    expect(find.textContaining('தமிழ் வசனம்'), findsWidgets);
  });

  testWidgets(
      'Surrounding chapters are preloaded into loadedChapters so scrolling into next chapter renders without stuck loader',
      (tester) async {
    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 29,
      saveProgress: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: BibleScreen(controller: controller),
      ),
    );
    controller.init();

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // Verify John 4 was preloaded directly into controller.state.loadedChapters
    const john4Id = 43 * 1000 + 4;
    expect(controller.state.loadedChapters.containsKey(john4Id), isTrue,
        reason: 'preloadAround must populate loadedChapters');
    expect(controller.state.loadedChapters[john4Id], isNotEmpty);

    // Scroll down past the end of John 3 into John 4
    await tester.drag(find.byType(ScrollablePositionedList), const Offset(0, -600));
    await tester.pumpAndSettle();

    // Let DB-backed async work (verse rows, highlight load) finish so no
    // sqflite transaction timer stays pending when the test ends.
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 150));
    });
    await tester.pumpAndSettle();

    // Verify John 4 verses are visible and rendered without placeholder skeleton
    expect(find.textContaining('Verse text for John 4:'), findsWidgets);
  });

  testWidgets(
      'Switching version preserves the current verse position on screen',
      (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final controller = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'John',
      initialChapter: 3,
      initialVerse: 1,
      saveProgress: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
        home: BibleScreen(controller: controller),
      ),
    );
    controller.init();

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();

    // Scroll down to a specific verse so a non-trivial position is visible.
    for (var i = 0; i < 12; i++) {
      await tester.drag(
          find.byType(ScrollablePositionedList), const Offset(0, -160));
      await tester.pump(const Duration(milliseconds: 16));
    }
    await tester.pumpAndSettle();

    // The reader must be tracking a verse well past 1.
    expect(controller.currentVerse, greaterThan(3),
        reason: 'manual scrolling should update the tracked visible verse');

    // Switch version while preserving position.
    final tamilVersion =
        controller.versions.firstWhere((v) => v.shortname == 'TAOBVSI');
    await tester.runAsync(() async {
      await controller.selectVersion(tamilVersion);
    });

    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pumpAndSettle();
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    // The visible verse must be preserved, not reset to verse 1.
    final verse = controller.currentVerse;
    expect(verse, greaterThan(3),
        reason: 'version switch must keep the current verse position');

    final topVerse = find.textContaining(RegExp('யோவான் 3:$verse '));
    expect(topVerse, findsOneWidget,
        reason: 'the verse the user was reading must still be on screen');
    expect(find.textContaining('யோவான் 3:1 '), findsNothing,
        reason: 'reader must not jump back to verse 1 after a version switch');
  });
}

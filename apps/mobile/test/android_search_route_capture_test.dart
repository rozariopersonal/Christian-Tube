import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/wftw_index_entry.dart';
import 'package:mobile/features/articles/screens/article_browser_screen.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/screens/audio_library_screen.dart';
import 'package:mobile/features/audio/screens/audio_series_screen.dart';
import 'package:mobile/features/bible/screens/bible_search_screen.dart';
import 'package:mobile/features/books/screens/books_catalog_screen.dart';
import 'package:mobile/features/books/services/book_service.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

final root = GlobalKey();
const font = 'ReviewFont';

Future<void> mount(WidgetTester tester, Widget child, {Color? primary}) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(RepaintBoundary(
    key: root,
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: primary ?? const Color(0xff3866ff), primary: primary),
        extensions: const [AppTokens.light],
        fontFamily: font,
      ),
      home: child,
    ),
  ));
}
Future<void> waitFor(WidgetTester tester, Finder finder) async {
  for (var i = 0; i < 90 && finder.evaluate().isEmpty; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 35)));
    await tester.pump(const Duration(milliseconds: 100));
  }
  expect(finder, findsOneWidget);
}
Future<void> capture(WidgetTester tester, String file) async {
  final field = find.byType(PillSearchField);
  await waitFor(tester, field);
  await tester.ensureVisible(field);
  FocusManager.instance.primaryFocus?.unfocus();
  await tester.pump(const Duration(milliseconds: 400));
  expect(tester.takeException(), isNull);
  final action = find.descendant(of: field, matching: find.byTooltip('Search'));
  expect(action, findsOneWidget);
  expect(tester.getSize(action).width, greaterThanOrEqualTo(48));
  final owner = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  await tester.runAsync(() async {
    final image = await owner.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    await Directory('search-captures').create(recursive: true);
    await File('search-captures/$file.png').writeAsBytes(bytes!.buffer.asUint8List());
    image.dispose();
  });
}
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    final bytes = await File('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf').readAsBytes();
    await (FontLoader(font)..addFont(Future.value(ByteData.sublistView(bytes)))).load();
    final iconBytes = await File(Platform.environment['REVIEW_MATERIAL_FONT']!).readAsBytes();
    await (FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(iconBytes)))).load();
    SharedPreferences.setMockInitialValues({});
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    final books = BookService.instance..overrideDbPath = inMemoryDatabasePath;
    await books.initialize();
    await books.getBooks();
  });

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('plugins.flutter.io/path_provider'),
          (_) async => Directory.systemTemp.path,
        );
  });

  testWidgets('Audio hub opens real interactive search', (tester) async {
    AudioLibraryController.resetSharedForTesting();
    RemoteAudioCatalogAdapter.seedCacheForTesting([
      const AudioSeries(id: 'romans', title: 'Romans Exposition', description: 'A study in Romans', speaker: 'Zac Poonen', trackCount: 24, category: 'Verse By Verse', language: 'en'),
      const AudioSeries(id: 'hebrews', title: 'Hebrews Exposition', description: 'A study in Hebrews', speaker: 'Zac Poonen', trackCount: 13, category: 'Verse By Verse', language: 'en'),
    ]);
    final languages = LibraryLanguagesController({'All'});
    addTearDown(languages.dispose);
    await mount(tester, AudioLibraryScreen(langController: languages));
    await tester.pump(const Duration(seconds: 2));
    await waitFor(tester, find.byIcon(Icons.search_rounded));
    await tester.tap(find.byIcon(Icons.search_rounded));
    await tester.pumpAndSettle();
    await capture(tester, '01-audio-search');
  });
  testWidgets('Audio series keeps its real track search', (tester) async {
    const series = AudioSeries(
      id: 'fixture-audio-tracks', title: 'Romans Exposition', description: 'A chapter-by-chapter series', speaker: 'Zac Poonen', category: 'Verse By Verse', language: 'en', trackCount: 2,
      tracks: [
        AudioTrack(id: 'r1', title: 'The Gospel of God', seriesId: 'fixture-audio-tracks', seriesTitle: 'Romans Exposition', speaker: 'Zac Poonen', durationSeconds: 420, audioUrl: 'https://example.test/r1.mp3'),
        AudioTrack(id: 'r2', title: 'Living by Faith', seriesId: 'fixture-audio-tracks', seriesTitle: 'Romans Exposition', speaker: 'Zac Poonen', durationSeconds: 360, audioUrl: 'https://example.test/r2.mp3'),
      ],
    );
    await mount(tester, AudioSeriesScreen(seriesId: series.id, initialSeries: series));
    await capture(tester, '02-audio-tracks');
  });
  testWidgets('Books library uses shared search after catalog load', (tester) async {
    final languages = LibraryLanguagesController({'All'});
    addTearDown(languages.dispose);
    await mount(tester, BooksCatalogScreen(langController: languages));
    await capture(tester, '03-books-library');
  });
  testWidgets('Dedicated Bible search shows the filled icon action', (tester) async {
    await mount(
      tester,
      const BibleSearchScreen(versionId: 'NLT'),
      primary: const Color(0xff8b5cf6),
    );
    final action = find.byKey(const ValueKey('inline-search-submit'));
    await waitFor(tester, action);
    expect(tester.getSize(action), const Size(48, 48));
    expect(find.text('Search'), findsNothing);
    await tester.enterText(find.byType(TextField), 'faith');
    await tester.pump();
    final shell = find.descendant(
      of: find.byType(PillSearchField),
      matching: find.byWidgetPredicate(
        (widget) => widget is Container && widget.decoration is BoxDecoration,
      ),
    );
    final rect = tester.getRect(shell);
    final box = tester.getRect(action);
    expect(box.top - rect.top, closeTo(rect.right - box.right, 0.01));
    expect(rect.bottom - box.bottom, closeTo(rect.right - box.right, 0.01));
    await capture(tester, '05-bible-search-submit');
  });
  testWidgets('Articles use shared search in the actual list', (tester) async {
    await mount(tester, ArticleBrowserScreen(loader: () async => const [
      WftwIndexEntry(id: '2026_09_06', title: 'Few Will Find the Narrow Way', date: '2026-09-06', year: 2026),
      WftwIndexEntry(id: '2001_01_07', title: 'Three Marks Of A Spiritual Man', date: '2001-01-07', year: 2001),
      WftwIndexEntry(id: '2025_01_05', title: 'A Life of Prayer', date: '2025-01-05', year: 2025),
    ]));
    await capture(tester, '04-articles');
  });
}

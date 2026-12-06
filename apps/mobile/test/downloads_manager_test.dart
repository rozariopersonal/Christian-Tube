import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/downloads/controllers/downloads_controller.dart';
import 'package:mobile/features/downloads/models/download_category.dart';
import 'package:mobile/features/downloads/screens/downloads_manager_screen.dart';
import 'package:mobile/features/downloads/widgets/categories/articles_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/audio_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/bibles_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/books_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/dictionaries_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/fonts_category_view.dart';
import 'package:mobile/features/downloads/widgets/categories/songs_category_view.dart';
import 'package:mobile/features/downloads/widgets/common/download_empty_state.dart';
import 'package:mobile/features/downloads/widgets/common/downloads_bento_overview.dart';
import 'package:mobile/features/downloads/widgets/common/downloads_navigation_widgets.dart';
import 'package:mobile/features/downloads/widgets/common/downloads_search_results.dart';
import 'package:mobile/features/downloads/widgets/common/floating_download_dock.dart';
import 'package:mobile/features/downloads/widgets/common/storage_donut_card.dart';
import 'package:mobile/features/songs/services/songs_download_manager.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _MockSongsDownloadManager extends Mock implements SongsDownloadManager {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    const channel = MethodChannel('plugins.flutter.io/path_provider');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (MethodCall methodCall) async {
      return Directory.systemTemp.path;
    });
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget buildFrame(
    Widget child, {
    Size size = const Size(360, 640),
    TextScaler textScaler = TextScaler.noScaling,
  }) {
    return MaterialApp(
      theme: ThemeData(
        extensions: const [AppTokens.dark],
      ),
      home: MediaQuery(
        data: MediaQueryData(
          size: size,
          textScaler: textScaler,
        ),
        child: child,
      ),
    );
  }

  group('DownloadsManagerScreen Adaptive UI & Navigation (AGENTS.md)', () {
    testWidgets(
        'renders without overflow at 320, 600, 840, and 1400px with no back arrows',
        (tester) async {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(() => tester.view.resetPhysicalSize());

        await tester.pumpWidget(
          buildFrame(
            const DownloadsManagerScreen(),
            size: Size(width, 800),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Offline Library'), findsOneWidget);
        expect(
          find.descendant(
            of: find.byType(AppBar),
            matching: find.byIcon(Icons.arrow_back),
          ),
          findsNothing,
        );
        expect(
          find.descendant(
            of: find.byType(AppBar),
            matching: find.byIcon(Icons.arrow_back_ios),
          ),
          findsNothing,
        );
        expect(tester.takeException(), isNull,
            reason: 'Width $width must render without overflow');
      }

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'compact (360px) shows Bento Overview Hub and drills into category strip',
        (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        buildFrame(
          const DownloadsManagerScreen(),
          size: const Size(360, 800),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(DownloadsBentoOverview), findsOneWidget);
      expect(find.text('Offline Library'), findsOneWidget);
      expect(find.byType(StorageDonutCard), findsOneWidget);
      expect(find.text('Offline Storage'), findsOneWidget);
      expect(find.text('Full Language Bundle'), findsOneWidget);

      for (final cat in DownloadCategory.browsingCategories) {
        expect(find.text(cat.label), findsOneWidget);
      }

      // Drill into Bibles from Bento tile
      await tester.ensureVisible(find.text('Bibles'));
      await tester.tap(find.text('Bibles'));
      await tester.pumpAndSettle();

      expect(find.byType(DownloadsCategoryStrip), findsOneWidget);
      expect(find.byType(BiblesCategoryView), findsOneWidget);
      expect(find.widgetWithText(ChoiceChip, 'Overview'), findsOneWidget);
      for (final cat in DownloadCategory.browsingCategories) {
        expect(find.widgetWithText(ChoiceChip, cat.label), findsOneWidget);
      }
      expect(tester.takeException(), isNull);

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'expanded (1200px) shows Split Layout and switches across all 7 categories',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        buildFrame(
          const DownloadsManagerScreen(),
          size: const Size(1200, 800),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(DownloadsExpandedRail), findsOneWidget);
      expect(find.text('Optimize Space'), findsOneWidget);
      expect(find.byType(BiblesCategoryView), findsOneWidget);

      final expectedViews = <DownloadCategory, Type>{
        DownloadCategory.bibles: BiblesCategoryView,
        DownloadCategory.books: BooksCategoryView,
        DownloadCategory.articles: ArticlesCategoryView,
        DownloadCategory.dictionaries: DictionariesCategoryView,
        DownloadCategory.fonts: FontsCategoryView,
        DownloadCategory.audio: AudioCategoryView,
        DownloadCategory.songs: SongsCategoryView,
      };

      for (final entry in expectedViews.entries) {
        final railItem = find.descendant(
          of: find.byType(DownloadsExpandedRail),
          matching: find.text(entry.key.label),
        );
        await tester.ensureVisible(railItem);
        await tester.tap(railItem);
        await tester.pumpAndSettle();

        expect(find.byType(entry.value), findsOneWidget,
            reason: 'Selecting ${entry.key.label} must render ${entry.value}');
      }

      expect(tester.takeException(), isNull);
      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets('supports deep-link initialCategory and legacy initialTab',
        (tester) async {
      tester.view.physicalSize = const Size(840, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        buildFrame(
          const DownloadsManagerScreen(
            initialCategory: DownloadCategory.bibles,
          ),
          size: const Size(840, 800),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(BiblesCategoryView), findsOneWidget);

      // Legacy initialTab: 3 -> Books
      await tester.pumpWidget(
        buildFrame(
          const DownloadsManagerScreen(initialTab: 3),
          size: const Size(840, 800),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(BooksCategoryView), findsOneWidget);

      expect(tester.takeException(), isNull);
      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets('Global Search shows matching items and empty state on no match',
        (tester) async {
      tester.view.physicalSize = const Size(840, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        buildFrame(
          const DownloadsManagerScreen(),
          size: const Size(840, 800),
        ),
      );
      await tester.pumpAndSettle();

      final searchField = find.byKey(const ValueKey('downloads_global_search'));
      expect(searchField, findsOneWidget);

      await tester.enterText(searchField, 'Tamil');
      await tester.pumpAndSettle();
      expect(find.byType(DownloadsSearchResults), findsOneWidget);
      expect(find.byType(DownloadEmptyState), findsNothing);
      expect(find.byType(BibleDownloadCard), findsWidgets);
      expect(find.textContaining('Tamil'), findsWidgets);

      await tester.enterText(searchField, 'zzzz_no_match');
      await tester.pumpAndSettle();
      expect(find.byType(DownloadEmptyState), findsOneWidget);

      expect(tester.takeException(), isNull);
      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'All 8 DownloadCategory values render without overflow or idle spinners at 320px with 1.5x text scale',
        (tester) async {
      tester.view.physicalSize = const Size(320, 700);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      for (final category in DownloadCategory.values) {
        await tester.pumpWidget(
          buildFrame(
            DownloadsManagerScreen(initialCategory: category),
            size: const Size(320, 700),
            textScaler: const TextScaler.linear(1.5),
          ),
        );
        await tester.pumpAndSettle();
        await tester.pump(const Duration(milliseconds: 700));

        expect(find.byType(CircularProgressIndicator), findsNothing,
            reason: 'Category $category must not show idle CircularProgressIndicator');
        expect(tester.takeException(), isNull,
            reason:
                'Category $category must not overflow at 320px with 1.5x text scale');
      }

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'expanded (1200px): tapping FloatingDownloadDock while searching clears search and jumps to category',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      final mockSongs = _MockSongsDownloadManager();
      when(() => mockSongs.addListener(any())).thenReturn(null);
      when(() => mockSongs.removeListener(any())).thenReturn(null);
      when(() => mockSongs.initialize()).thenAnswer((_) async {});
      when(() => mockSongs.isInstalled).thenReturn(false);
      when(() => mockSongs.isDownloading).thenReturn(true);
      when(() => mockSongs.downloadProgress).thenReturn(0.42);

      final controller = DownloadsController(songsManager: mockSongs);
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        buildFrame(
          DownloadsManagerScreen(controller: controller),
          size: const Size(1200, 800),
        ),
      );
      await tester.pumpAndSettle();

      final searchField = find.byKey(const ValueKey('downloads_global_search'));
      await tester.enterText(searchField, 'Tamil');
      await tester.pumpAndSettle();

      expect(find.text('Search Results'), findsOneWidget);
      expect(find.byType(DownloadsSearchResults), findsOneWidget);
      expect(find.byType(FloatingDownloadDock), findsOneWidget);

      await tester.tap(find.byType(FloatingDownloadDock));
      await tester.pumpAndSettle();

      expect(controller.state.globalSearch, isEmpty);
      expect(find.byType(DownloadsSearchResults), findsNothing);
      expect(find.byType(SongsCategoryView), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'compact (360px): system back while searching clears search instead of popping route',
        (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            extensions: const [AppTokens.dark],
          ),
          home: MediaQuery(
            data: const MediaQueryData(size: Size(360, 800)),
            child: Builder(
              builder: (context) => Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const DownloadsManagerScreen(),
                        ),
                      );
                    },
                    child: const Text('Open Downloads'),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Open Downloads'));
      await tester.pumpAndSettle();

      expect(find.text('Offline Library'), findsOneWidget);
      expect(find.byType(DownloadsBentoOverview), findsOneWidget);

      final searchField = find.byKey(const ValueKey('downloads_global_search'));
      await tester.enterText(searchField, 'Tamil');
      await tester.pumpAndSettle();

      expect(find.text('Search Results'), findsOneWidget);
      expect(find.byType(DownloadsSearchResults), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      expect(find.byType(DownloadsManagerScreen), findsOneWidget);
      expect(find.text('Offline Library'), findsOneWidget);
      expect(find.byType(DownloadsBentoOverview), findsOneWidget);
      expect(find.byType(DownloadsSearchResults), findsNothing);
      expect(tester.takeException(), isNull);

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'didUpdateWidget clears active Global Search without build-phase error',
        (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.dark]),
          home: const DownloadsManagerScreen(
            initialCategory: DownloadCategory.overview,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('downloads_global_search')),
        'Tamil',
      );
      await tester.pumpAndSettle();
      expect(find.byType(DownloadsSearchResults), findsOneWidget);

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.dark]),
          home: const DownloadsManagerScreen(
            initialCategory: DownloadCategory.bibles,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(DownloadsSearchResults), findsNothing);
      expect(find.text('Bibles'), findsWidgets);

      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets('No overflow at 320px and 600px with 1.6x text scale',
        (tester) async {
      for (final size in const [Size(320, 800), Size(600, 900)]) {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;

        for (final category in const [
          DownloadCategory.overview,
          DownloadCategory.bibles,
          DownloadCategory.books,
          DownloadCategory.articles,
          DownloadCategory.dictionaries,
          DownloadCategory.fonts,
          DownloadCategory.audio,
          DownloadCategory.songs,
        ]) {
          await tester.pumpWidget(
            MaterialApp(
              theme: ThemeData(extensions: const [AppTokens.dark]),
              home: MediaQuery(
                data: MediaQueryData(
                  size: size,
                  textScaler: const TextScaler.linear(1.6),
                ),
                child: DownloadsManagerScreen(initialCategory: category),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(
            tester.takeException(),
            isNull,
            reason: 'Overflow at ${size.width}px for $category at 1.6x text scale',
          );
        }
      }
      tester.view.resetPhysicalSize();
      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets(
        'CategoryLanguageBar All/Saved toggle is idempotent on repeated taps',
        (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() => tester.view.resetPhysicalSize());

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.dark]),
          home: const DownloadsManagerScreen(
            initialCategory: DownloadCategory.bibles,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // The segmented toggle has 'All' and 'Saved' buttons inside CategoryLanguageBar.
      // Tapping 'Saved' selects Saved; tapping 'Saved' a second time must NOT flip back to 'All'.
      final savedButton = find.text('Saved');
      expect(savedButton, findsOneWidget);

      await tester.tap(savedButton);
      await tester.pumpAndSettle();
      await tester.tap(savedButton);
      await tester.pumpAndSettle();

      // With no Bibles installed in default test env, Saved-only shows the empty state.
      expect(find.text('No Bibles Found'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.pump(const Duration(seconds: 11));
    });
  });
}

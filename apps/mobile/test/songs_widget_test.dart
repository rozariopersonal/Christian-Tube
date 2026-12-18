import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/navigation/app_page_transitions.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/songs/models/song.dart';
import 'package:mobile/features/songs/screens/song_reader_screen.dart';
import 'package:mobile/features/songs/screens/songs_library_screen.dart';
import 'package:mobile/features/songs/adapters/song_catalog_adapter.dart';
import 'package:mobile/features/songs/services/songs_catalog_service.dart';
import 'package:mobile/features/songs/widgets/song_card.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.dark],
    );

Song _song({
  required String id,
  required String title,
  String? titleRoman,
  String? author,
  String? album,
  String? collection,
  String language = 'en',
  List<String> verses = const ['Verse one line one\nVerse one line two',
                               'Verse two line one\nVerse two line two'],
  List<String> versesRoman = const [],
}) {
  return Song(
    id: id, title: title, titleRoman: titleRoman, author: author, album: album,
    collection: collection, language: language, verses: verses,
    versesRoman: versesRoman,
  );
}

class _FakeAdapter implements SongCatalogAdapter {
  final List<Song> songs;
  _FakeAdapter(this.songs);

  @override
  Future<List<Song>> fetchSongs({bool forceRefresh = false}) async => songs;

  @override
  Future<Song?> fetchSong(String songId, {bool forceRefresh = false}) async =>
      songs.where((s) => s.id == songId).firstOrNull;

  @override
  Future<List<Song>> search(String query, {int limit = 50}) async {
    final term = query.trim();
    if (term.isEmpty) return const [];
    return songs.where((s) => s.matchesQuery(term)).take(limit).toList();
  }
}

const List<double> kBreakpoints = [320, 600, 840, 1400];

void main() {
  group('SongReaderScreen', () {
    final testSong = _song(
      id: 's1', title: 'Amazing Grace',
      author: 'John Newton', collection: 'Hymnal',
      language: 'en',
    );

    setUp(() {
      SharedPreferences.setMockInitialValues({});
    });

    for (final width in kBreakpoints) {
      testWidgets('renders without overflow at ${width}px', (tester) async {
        setSurfaceSize(tester, width, 800);
        await tester.pumpWidget(MaterialApp(
          theme: testTheme(),
          home: SongReaderScreen(initialSong: testSong),
        ));
        await tester.pumpAndSettle();

        expect(find.text('Amazing Grace'), findsWidgets);
        expect(find.text('By John Newton'), findsOneWidget);
        expect(find.text('Hymnal'), findsWidgets);
        expect(find.text('1'), findsOneWidget);
        expect(find.text('2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('renders transliteration when enabled and hides it by default',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      final tamilSong = _song(
        id: 'ta-141', title: 'எனக்காய் ஜீவன் விட்டவரே',
        titleRoman: 'Enakkaai Jeevan Vittavarae',
        language: 'ta',
        verses: const ['எனக்காய் ஜீவன் விட்டவரே\nஎன்னோடிருக்க எழுந்தவரே'],
        versesRoman: const ['Enakkaai jeevan vittavarae\nEnnodirukka ezhunthavarae'],
      );

      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongReaderScreen(initialSong: tamilSong),
      ));
      await tester.pumpAndSettle();

      // Default: Tamil script only, transliteration hidden.
      expect(find.text('எனக்காய் ஜீவன் விட்டவரே'), findsWidgets);
      expect(find.text('Enakkaai jeevan vittavarae\nEnnodirukka ezhunthavarae'), findsNothing);

      // Toggle on → transliteration appears.
      await tester.tap(find.byIcon(Icons.translate_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Enakkaai Jeevan Vittavarae'), findsWidgets);
      expect(find.text('Enakkaai jeevan vittavarae\nEnnodirukka ezhunthavarae'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('shows a not-found state for an empty song', (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: const SongReaderScreen(initialSong: Song.empty()),
      ));
      await tester.pumpAndSettle();

      expect(find.text('Song not found'), findsOneWidget);
      expect(find.text('1'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  group('SongsLibraryScreen', () {
    final songs = [
      _song(id: 'a', title: 'Song A', author: 'Author1', album: 'Album1',
            collection: 'Col1', language: 'en'),
      _song(id: 'b', title: 'Song B', author: 'Author2', album: 'Album1',
            collection: 'Col2', language: 'en'),
      _song(id: 'c', title: 'Song C', author: 'Author1', album: 'Album2',
            collection: 'Col1', language: 'ta'),
    ];

    SongsCatalogService fakeService() => SongsCatalogService(
      adapter: _FakeAdapter(songs),
    );

    for (final width in kBreakpoints) {
      testWidgets('renders without overflow at ${width}px', (tester) async {
        setSurfaceSize(tester, width, 800);
        await tester.pumpWidget(MaterialApp(
          theme: testTheme(),
          home: SongsLibraryScreen(service: fakeService()),
        ));
        await tester.pumpAndSettle();

        expect(find.text('Songbook'), findsWidgets);
        expect(find.text('Song A'), findsOneWidget);
        expect(find.text('Song B'), findsOneWidget);
        expect(find.text('Song C'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('shows language filter bar without grouping tabs',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      expect(find.text('Songbook'), findsOneWidget);
      expect(find.text('Albums'), findsNothing);
      expect(find.text('Authors'), findsNothing);
      expect(find.text('Collections'), findsNothing);
      expect(find.byIcon(Icons.tune_rounded), findsNothing);
      expect(find.byKey(const ValueKey('library-language-en')), findsOneWidget);
      expect(find.byKey(const ValueKey('library-language-ta')), findsOneWidget);
    });

    testWidgets('search field filters the list', (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Song A');
      await tester.pumpAndSettle();

      expect(find.byType(SongCard), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(SongCard),
          matching: find.text('Song A'),
        ),
        findsOneWidget,
      );
      expect(find.text('Song B'), findsNothing);
      expect(find.text('Song C'), findsNothing);
    });

    testWidgets('search matches an author and clears back to full list',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Author2');
      await tester.pumpAndSettle();

      expect(find.text('Song B'), findsOneWidget);
      expect(find.text('Song A'), findsNothing);

      // Clear via the suffix button restores the full grouped list.
      await tester.tap(find.byTooltip('Clear text'));
      await tester.pumpAndSettle();
      expect(find.text('Song A'), findsOneWidget);
      expect(find.text('Song B'), findsOneWidget);
      expect(find.text('Song C'), findsOneWidget);
    });

    testWidgets('search shows an empty state when nothing matches',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'zzzz');
      await tester.pumpAndSettle();

      expect(find.text('No matching songs'), findsOneWidget);
      expect(find.text('Reset Filters'), findsOneWidget);
      expect(find.text('Song A'), findsNothing);
    });

    testWidgets('songs render as list rows, not grid tiles', (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      expect(find.byType(SliverGrid), findsNothing);
      expect(find.byType(SliverList), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    testWidgets('shows the offline download action on native', (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(service: fakeService()),
      ));
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.download_outlined), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('adjusts font size and opens overflow menu at 320px',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      final tamilSong = _song(
        id: 'ta-font',
        title: 'ஆண்டவரே',
        titleRoman: 'Aandavare',
        author: 'Author',
        collection: 'Zion',
        language: 'ta',
        verses: const ['வரி ஒன்று'],
        versesRoman: const ['Vari ondru'],
      );
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongReaderScreen(initialSong: tamilSong),
      ));
      await tester.pumpAndSettle();

      await tester.tap(find.byIcon(Icons.text_increase_rounded));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.text_decrease_rounded));
      await tester.pumpAndSettle();

      // At 320px, actions collapse into the overflow PopupMenuButton.
      setSurfaceSize(tester, 320, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongReaderScreen(initialSong: tamilSong),
      ));
      await tester.pumpAndSettle();

      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Show Romanized'));
      await tester.pumpAndSettle();
      expect(find.text('Vari ondru'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('shows skeleton while loading, filters by chip, and resets empty state',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      final completer = Completer<List<Song>>();
      final loadingService = SongsCatalogService(
        adapter: _DelayedFakeAdapter(completer.future),
      );
      final langController = LibraryLanguagesController({'ta', 'en'});
      addTearDown(langController.dispose);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: SongsLibraryScreen(
          service: loadingService,
          langController: langController,
        ),
      ));
      await tester.pump();
      expect(find.byKey(const ValueKey('songs_skeleton')), findsOneWidget);

      final romanSongs = [
        _song(
          id: 'r1',
          title: 'ஆண்டவரே',
          titleRoman: 'Aandavare',
          author: 'Author1',
          collection: 'Zion',
          language: 'ta',
        ),
        _song(
          id: 'r2',
          title: 'Amazing Grace',
          author: 'John Newton',
          collection: 'SDA Hymnal',
          language: 'en',
        ),
      ];
      completer.complete(romanSongs);
      await tester.pumpAndSettle();

      expect(find.text('Aandavare'), findsOneWidget);

      // Tap English quick chip
      await tester.tap(find.byKey(const ValueKey('library-language-en')));
      await tester.pumpAndSettle();
      expect(find.text('Amazing Grace'), findsOneWidget);
      expect(find.text('Aandavare'), findsNothing);

      expect(find.byIcon(Icons.tune_rounded), findsNothing);
      expect(langController.state.selectedLanguages, {'en', 'ta'});

      // Search non-existent -> tap Reset Filters
      await tester.enterText(find.byType(TextField), 'no-match-xyz');
      await tester.pumpAndSettle();
      expect(find.text('Reset Filters'), findsOneWidget);
      await tester.tap(find.text('Reset Filters'));
      await tester.pumpAndSettle();
      expect(find.text('Aandavare'), findsOneWidget);
      expect(langController.state.selectedLanguages, {'en', 'ta'});
      expect(tester.takeException(), isNull);
    });

    testWidgets('AppPageTransitions.sharedAxis works with reduced motion',
        (tester) async {
      final router = GoRouter(
        initialLocation: '/songs',
        routes: [
          GoRoute(
            path: '/songs',
            builder: (_, __) => SongsLibraryScreen(service: fakeService()),
          ),
          GoRoute(
            path: '/song/:id',
            pageBuilder: (context, state) => AppPageTransitions.sharedAxis(
              key: state.pageKey,
              child: SongReaderScreen(initialSong: songs.first),
            ),
          ),
        ],
      );
      await tester.pumpWidget(MediaQuery(
        data: const MediaQueryData(disableAnimations: true),
        child: MaterialApp.router(
          theme: testTheme(),
          routerConfig: router,
        ),
      ));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Song A'));
      await tester.pumpAndSettle();
      expect(find.text('Author1'), findsNothing);
      expect(find.text('By Author1'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}

class _DelayedFakeAdapter implements SongCatalogAdapter {
  final Future<List<Song>> future;
  _DelayedFakeAdapter(this.future);

  @override
  Future<List<Song>> fetchSongs({bool forceRefresh = false}) => future;

  @override
  Future<Song?> fetchSong(String songId, {bool forceRefresh = false}) async =>
      null;

  @override
  Future<List<Song>> search(String query, {int limit = 50}) async => const [];
}

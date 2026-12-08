import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/screens/audio_library_screen.dart';
import 'package:mobile/features/audio/screens/audio_section_screen.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';
import 'package:mobile/shared/ui/content_filter_bar.dart';
import 'package:mobile/shared/ui/hub_dashboard_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData _darkTheme() => ThemeData.dark().copyWith(
      extensions: [AppTokens.dark],
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    AudioLibraryController.resetSharedForTesting();
    RemoteAudioCatalogAdapter.seedCacheForTesting();
  });

  tearDown(() {
    AudioLibraryController.resetSharedForTesting();
  });

  group('AudioLibraryScreen Hub Tests', () {
    testWidgets('renders Audio title, Search button, and 3 HubDashboardCards without overflow',
        (tester) async {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        setSurfaceSize(tester, width, 900);
        await tester.pumpWidget(
          MaterialApp(
            theme: _darkTheme(),
            home: AudioLibraryScreen(
              langController: LibraryLanguagesController({'All'}),
            ),
          ),
        );
        await tester.pump(const Duration(seconds: 2));

        expect(find.text('Audio'), findsOneWidget);
        expect(find.byIcon(Icons.search_rounded), findsOneWidget);
        expect(find.byType(HubDashboardCard), findsNWidgets(3));
        expect(find.text('YouTube Audio'), findsOneWidget);
        expect(find.text('Archive'), findsOneWidget);
        expect(find.text('Songs'), findsOneWidget);
        expect(find.byIcon(Icons.arrow_back), findsNothing);
        expect(tester.takeException(), isNull, reason: 'Failed at width $width');
      }
    });

    testWidgets('tapping Hub cards pushes /audio/youtube, /audio/archive, /audio/songs without back arrows',
        (tester) async {
      final router = GoRouter(
        initialLocation: '/audio',
        routes: [
          GoRoute(
            path: '/audio',
            builder: (_, __) => AudioLibraryScreen(
              langController: LibraryLanguagesController({'All'}),
            ),
          ),
          GoRoute(
            path: '/audio/youtube',
            builder: (_, state) => AudioSectionScreen(
              format: AudioFormat.youtube,
              controller: state.extra is AudioLibraryController
                  ? state.extra as AudioLibraryController
                  : null,
            ),
          ),
          GoRoute(
            path: '/audio/archive',
            builder: (_, state) => AudioSectionScreen(
              format: AudioFormat.archive,
              controller: state.extra is AudioLibraryController
                  ? state.extra as AudioLibraryController
                  : null,
            ),
          ),
          GoRoute(
            path: '/audio/songs',
            builder: (_, state) => AudioSectionScreen(
              format: AudioFormat.songs,
              controller: state.extra is AudioLibraryController
                  ? state.extra as AudioLibraryController
                  : null,
            ),
          ),
        ],
      );

      setSurfaceSize(tester, 400, 900);
      await tester.pumpWidget(
        MaterialApp.router(
          theme: _darkTheme(),
          routerConfig: router,
        ),
      );
      await tester.pump(const Duration(seconds: 2));

      await tester.tap(find.text('YouTube Audio'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(AudioSectionScreen), findsOneWidget);
      expect(find.byType(ContentFilterBar), findsOneWidget);
      expect(find.text('Not following any channels yet'), findsOneWidget);
      expect(find.byIcon(Icons.arrow_back), findsNothing);

      router.pop();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));

      await tester.tap(find.text('Archive'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(AudioSectionScreen), findsOneWidget);
      expect(find.byType(ContentFilterBar), findsOneWidget);
      expect(find.byIcon(Icons.arrow_back), findsNothing);

      router.pop();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));

      await tester.tap(find.text('Songs'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(AudioSectionScreen), findsOneWidget);
      expect(find.text('Downloaded'), findsOneWidget);
      expect(find.text('In Progress'), findsOneWidget);
    });
  });

  group('AudioSectionScreen', () {
    testWidgets('search icon opens AudioSearchDelegate cleanly', (tester) async {
      RemoteAudioCatalogAdapter.seedCacheForTesting([
        const AudioSeries(
          id: 'romans',
          title: 'Romans Exposition',
          description: 'Study',
          speaker: 'Zac Poonen',
          trackCount: 24,
          category: 'Verse By Verse',
          language: 'en',
        ),
      ]);

      setSurfaceSize(tester, 600, 900);
      await tester.pumpWidget(
        MaterialApp(
          theme: _darkTheme(),
          home: AudioLibraryScreen(
            langController: LibraryLanguagesController({'All'}),
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 2));

      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Romans');
      await tester.pumpAndSettle();
      expect(find.text('Romans Exposition'), findsOneWidget);
    });

    testWidgets(
        'Archive section quick chips, filter sheet, empty Reset filters, and search work',
        (tester) async {
      RemoteAudioCatalogAdapter.seedCacheForTesting([
        const AudioSeries(
          id: 'romans',
          title: 'Romans Exposition',
          description: 'Study',
          speaker: 'Zac Poonen',
          trackCount: 24,
          category: 'Verse By Verse',
          language: 'en',
        ),
        const AudioSeries(
          id: 'living',
          title: 'Walk With God',
          description: 'Talks',
          speaker: 'Zac Poonen',
          trackCount: 10,
          category: 'Christian Living',
          language: 'en',
        ),
        const AudioSeries(
          id: 'hymns',
          title: 'CFC Hymns',
          description: 'Songs',
          speaker: 'CFC',
          trackCount: 50,
          category: 'Songs',
          language: 'en',
        ),
      ]);

      final router = GoRouter(
        initialLocation: '/audio/archive',
        routes: [
          GoRoute(
            path: '/audio/archive',
            builder: (_, __) => AudioSectionScreen(
              format: AudioFormat.archive,
              controller: AudioLibraryController.shared,
            ),
          ),
          GoRoute(
            path: '/audio/series/:id',
            builder: (_, state) => Scaffold(
              body: Text('Series:${state.pathParameters['id']}'),
            ),
          ),
        ],
      );

      setSurfaceSize(tester, 400, 900);
      await tester.pumpWidget(
        MaterialApp.router(
          theme: _darkTheme(),
          routerConfig: router,
        ),
      );
      await tester.pump(const Duration(seconds: 2));

      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.text('Archive'),
        ),
        findsAtLeastNWidgets(1),
      );
      expect(find.text('Romans Exposition'), findsOneWidget);
      expect(find.text('Walk With God'), findsOneWidget);

      // Quick category chip filter + toggle off
      await tester.ensureVisible(find.text('Verse By Verse'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Verse By Verse'));
      await tester.pumpAndSettle();
      expect(find.text('Romans Exposition'), findsOneWidget);
      expect(find.text('Walk With God'), findsNothing);

      await tester.ensureVisible(find.text('Verse By Verse'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Verse By Verse'));
      await tester.pumpAndSettle();
      expect(find.text('Walk With God'), findsOneWidget);

      // Filter sheet status + category -> empty state -> Reset filters
      await tester.tap(find.bySemanticsLabel('Filters'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Downloaded'));
      await tester.ensureVisible(find.text('Christian Living').last);
      await tester.tap(find.text('Christian Living').last);
      await tester.pump();
      expect(find.text('Apply (2)'), findsOneWidget);
      await tester.tap(find.text('Apply (2)'));
      await tester.pumpAndSettle();

      expect(find.widgetWithText(OutlinedButton, 'Reset filters'), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Reset filters'));
      await tester.pumpAndSettle();
      expect(find.text('Romans Exposition'), findsOneWidget);

      // Search inside section screen navigates to series route
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Romans');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Romans Exposition').last);
      await tester.pumpAndSettle();
      expect(find.text('Series:romans'), findsOneWidget);
    });

    testWidgets('YouTube and Songs sections handle sort/status chips and refresh',
        (tester) async {
      RemoteAudioCatalogAdapter.seedCacheForTesting([
        const AudioSeries(
          id: 'yt1',
          title: 'Grace Sermon Series',
          description: 'YT',
          speaker: 'Grace Channel',
          trackCount: 15,
          category: 'Sermons',
          language: 'en',
          channelId: 'ch1',
        ),
        const AudioSeries(
          id: 'hymns',
          title: 'CFC Hymns',
          description: 'Songs',
          speaker: 'CFC',
          trackCount: 50,
          category: 'Songs',
          language: 'en',
        ),
      ]);

      final ytController = AudioLibraryController(
        langController: LibraryLanguagesController({'All'}),
      );
      addTearDown(ytController.dispose);

      setSurfaceSize(tester, 600, 900);
      await tester.pumpWidget(
        MaterialApp(
          theme: _darkTheme(),
          home: AudioSectionScreen(
            format: AudioFormat.youtube,
            controller: ytController,
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 2));

      expect(find.text('Curated'), findsOneWidget);
      await tester.tap(find.text('Curated'));
      await tester.pump();
      await tester.tap(find.text('Curated'));
      await tester.pump();
      expect(find.text('Most Tracks'), findsOneWidget);
      await tester.tap(find.text('Newest'));
      await tester.pump();
      await tester.ensureVisible(find.text('A–Z'));
      await tester.tap(find.text('A–Z'));
      await tester.pump();

      final songsController = AudioLibraryController(
        langController: LibraryLanguagesController({'All'}),
      );
      addTearDown(songsController.dispose);

      await tester.pumpWidget(
        MaterialApp(
          theme: _darkTheme(),
          home: AudioSectionScreen(
            format: AudioFormat.songs,
            controller: songsController,
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 2));

      expect(find.text('Curated'), findsOneWidget);
      await tester.tap(find.text('Curated'));
      await tester.pump();
      await tester.tap(find.text('Curated'));
      await tester.pump();
      await tester.tap(find.text('Downloaded'));
      await tester.pump();
      expect(find.widgetWithText(OutlinedButton, 'Reset filters'), findsOneWidget);
      await tester.tap(find.text('In Progress'));
      await tester.pump();
      await tester.tap(find.text('In Progress'));
      await tester.pump();
      expect(find.text('CFC Hymns'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.refresh_rounded));
      await tester.pump(const Duration(seconds: 1));
    });
  });
}

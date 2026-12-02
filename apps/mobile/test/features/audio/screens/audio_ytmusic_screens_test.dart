import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/widgets/ime_back_scope.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/controllers/audio_series_controller.dart';
import 'package:mobile/features/audio/models/audio_catalog_models.dart';
import 'package:mobile/features/audio/models/audio_scripture_ref.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/user_playlist_model.dart';
import 'package:mobile/features/audio/screens/audio_library_screen.dart';
import 'package:mobile/features/audio/screens/audio_search_screen.dart';
import 'package:mobile/features/audio/screens/audio_series_screen.dart';
import 'package:mobile/features/audio/services/audio_download_service.dart';
import 'package:mobile/features/audio/services/audio_local_store.dart';
import 'package:mobile/features/audio/widgets/audio_filter_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

ThemeData _buildTheme({required bool dark, bool amoled = false}) {
  final tokens = !dark
      ? AppTokens.light
      : (amoled ? AppTokens.dark.copyWith(background: AppTokens.dark.scrim) : AppTokens.dark);
  final scheme = ColorScheme.fromSeed(
    seedColor: tokens.accent,
    brightness: dark ? Brightness.dark : Brightness.light,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: tokens.background,
    extensions: [tokens],
  );
}

List<AudioTrack> _sampleTracks(int count, {String seriesId = 'series-1'}) {
  return List.generate(
    count,
    (i) => AudioTrack(
      id: 'track-$seriesId-${i + 1}',
      title: 'Sermon Part ${i + 1}: Walking in Grace',
      seriesId: seriesId,
      seriesTitle: 'Foundations of Faith',
      sequence: i + 1,
      contentKind: 'sermon',
      languages: const ['en'],
      topics: const ['Discipleship'],
      scriptureReferences: const [
        AudioScriptureRef(book: 'Romans', chapter: 8, verseStart: 1),
      ],
      durationSeconds: 1800,
      audioUrl: 'https://example.com/audio/${i + 1}.mp3',
    ),
  );
}

AudioLibraryViewState _sampleHomeState({
  AudioHomeView view = AudioHomeView.home,
  bool isOffline = false,
}) {
  final tracks = _sampleTracks(6);
  final series = AudioSeries(
    id: 'series-1',
    title: 'Foundations of Faith',
    description: 'Verse-by-verse teaching through Romans.',
    trackCount: tracks.length,
    category: 'Discipleship',
    language: 'en',
    languages: const ['en'],
    contentKinds: const ['sermon', 'bibleTeaching'],
    topics: const ['Discipleship'],
    channelId: 'ch-1',
    channelName: 'Grace Fellowship',
    latestPublishedAt: DateTime.utc(2026, 3, 1),
    tracks: tracks,
  );

  return AudioLibraryViewState(
    isLoading: false,
    isOffline: isOffline,
    view: view,
    scope: AudioHomeScope.all,
    allSeries: [series],
    featuredSeries: [series],
    availableLanguages: const ['en', 'ta'],
    availableTopics: const ['Discipleship', 'Bible Survey'],
    historyEntries: [
      AudioHistoryEntry(
        trackId: tracks.first.id,
        trackSnapshot: tracks.first,
        positionSeconds: 420,
        durationSeconds: 1800,
        playedAtMs: DateTime.utc(2026, 3, 2).millisecondsSinceEpoch,
      ),
    ],
    likedTracks: [tracks.first],
    watchLaterTracks: [tracks[1]],
    downloadedEntries: [
      AudioDownloadEntry(
        track: tracks.first,
        status: AudioDownloadStatus.completed,
        progress: 1.0,
        bytesReceived: 12 * 1024 * 1024,
        bytesTotal: 12 * 1024 * 1024,
      ),
    ],
    userPlaylists: const [
      UserPlaylistModel(
        id: 'pl-1',
        title: 'Morning Devotions',
        itemCount: 3,
      ),
    ],
    followedChannels: const [
      Channel(
        id: 'ch-1',
        title: 'Grace Fellowship',
        avatarUrl: '',
        videoCount: 42,
      ),
    ],
    subscribedChannelIds: const {'ch-1'},
    subscribedChannelNames: const {'grace fellowship'},
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('YT Music Audio Screens — Responsive & Theme Matrix', () {
    const widths = [320.0, 600.0, 840.0, 1400.0];
    final themeConfigs = [
      (name: 'Light', theme: _buildTheme(dark: false)),
      (name: 'Dark', theme: _buildTheme(dark: true)),
      (name: 'AMOLED', theme: _buildTheme(dark: true, amoled: true)),
    ];

    for (final width in widths) {
      for (final cfg in themeConfigs) {
        testWidgets(
          'AudioLibraryScreen Home renders cleanly at ${width.toInt()}dp in ${cfg.name}',
          (tester) async {
            tester.view.physicalSize = Size(width, 900);
            tester.view.devicePixelRatio = 1.0;
            addTearDown(tester.view.reset);

            final controller = AudioLibraryController(
              initialState: _sampleHomeState(),
              autoLoad: false,
            );
            addTearDown(controller.dispose);

            await tester.pumpWidget(
              MaterialApp(
                theme: cfg.theme,
                home: AudioLibraryScreen(controller: controller),
              ),
            );
            await tester.pump();

            expect(tester.takeException(), isNull);
            expect(find.text('Audio'), findsOneWidget);
            // Single pill row labels
            expect(find.text('All'), findsOneWidget);
            expect(find.text('Following'), findsOneWidget);
            expect(find.text('Sermons'), findsOneWidget);
            expect(find.text('Teaching'), findsOneWidget);
            expect(find.text('Songs'), findsOneWidget);
            expect(find.text('Library'), findsOneWidget);
            // Zero speaker labels & zero manual back arrows
            expect(find.text('Speakers'), findsNothing);
            expect(find.text('By Speaker'), findsNothing);
            expect(find.byIcon(Icons.arrow_back), findsNothing);
            expect(find.byIcon(Icons.arrow_back_ios), findsNothing);
          },
        );
      }
    }

    testWidgets(
      'AudioLibraryScreen Unified Library view renders Smart Lists, Playlists & Followed Channels cleanly at 320dp & 840dp',
      (tester) async {
        for (final width in [320.0, 840.0]) {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;

          final controller = AudioLibraryController(
            initialState: _sampleHomeState(view: AudioHomeView.library),
            autoLoad: false,
          );

          await tester.pumpWidget(
            MaterialApp(
              theme: _buildTheme(dark: true, amoled: true),
              home: AudioLibraryScreen(controller: controller),
            ),
          );
          await tester.pump();

          expect(tester.takeException(), isNull);
          expect(find.text('Liked'), findsOneWidget);
          expect(find.text('Watch Later'), findsOneWidget);
          expect(find.text('Downloads'), findsOneWidget);
          expect(find.text('History'), findsOneWidget);
          expect(find.text('Your Playlists'), findsOneWidget);
          expect(find.text('Morning Devotions'), findsOneWidget);
          expect(find.text('Followed Channels'), findsOneWidget);
          expect(find.text('Grace Fellowship'), findsOneWidget);
          expect(find.byIcon(Icons.arrow_back), findsNothing);

          controller.dispose();
        }
        tester.view.reset();
      },
    );

    testWidgets(
      'Graceful Offline-First Mode displays offline banner and promotes downloads',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final controller = AudioLibraryController(
          initialState: _sampleHomeState(isOffline: true),
          autoLoad: false,
        );
        addTearDown(controller.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(dark: false),
            home: AudioLibraryScreen(controller: controller),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.text("You're offline · Showing downloads"), findsOneWidget);
        expect(find.text('Downloaded for offline'), findsOneWidget);
      },
    );

    testWidgets(
      'Tap-Only Filter Sheet has zero text inputs and updates live result count',
      (tester) async {
        tester.view.physicalSize = const Size(420, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(dark: true),
            home: Scaffold(
              body: AudioFilterSheet(
                initialDraft: const AudioFilterDraft(),
                availableLanguages: const ['en', 'ta'],
                availableTopics: const ['Discipleship', 'Bible Survey'],
                countBuilder: (draft) => draft.languages.isEmpty ? 12 : 4,
              ),
            ),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        // Strictly zero text inputs
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(EditableText), findsNothing);

        expect(find.text('Language'), findsOneWidget);
        expect(find.text('Topic'), findsOneWidget);
        expect(find.text('Bible Book'), findsOneWidget);
        expect(find.text('Show 12 results'), findsOneWidget);

        await tester.tap(find.text('English'));
        await tester.pump();
        expect(find.text('Show 4 results'), findsOneWidget);

        await tester.tap(find.text('Reset'));
        await tester.pump();
        expect(find.text('Show 12 results'), findsOneWidget);
      },
    );

    testWidgets(
      'AudioSeriesScreen hides inline search when <= 12 tracks and shows it when > 12 tracks',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final smallTracks = _sampleTracks(5, seriesId: 's-small');
        final smallController = AudioSeriesController(
          seriesId: 's-small',
          autoLoad: false,
          initialState: AudioSeriesViewState(
            isLoading: false,
            series: AudioSeries(
              id: 's-small',
              title: 'Short Series',
              description: 'Five messages.',
              trackCount: 5,
              category: 'Teachings',
              channelName: 'Grace Fellowship',
              tracks: smallTracks,
            ),
          ),
        );
        addTearDown(smallController.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(dark: false),
            home: AudioSeriesScreen(
              seriesId: 's-small',
              controller: smallController,
            ),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.byType(TextField), findsNothing);
        expect(find.byIcon(Icons.arrow_back), findsNothing);

        final largeTracks = _sampleTracks(15, seriesId: 's-large');
        final largeController = AudioSeriesController(
          seriesId: 's-large',
          autoLoad: false,
          initialState: AudioSeriesViewState(
            isLoading: false,
            series: AudioSeries(
              id: 's-large',
              title: 'Long Series',
              description: 'Fifteen messages.',
              trackCount: 15,
              category: 'Teachings',
              channelName: 'Grace Fellowship',
              tracks: largeTracks,
            ),
          ),
        );
        addTearDown(largeController.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(dark: true, amoled: true),
            home: AudioSeriesScreen(
              key: const ValueKey('s-large'),
              seriesId: 's-large',
              controller: largeController,
            ),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.byType(TextField), findsOneWidget);
        expect(find.byIcon(Icons.arrow_back), findsNothing);
      },
    );

    testWidgets(
      'AudioSearchScreen is wrapped in ImeBackScope with type tabs and zero back arrows',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _buildTheme(dark: false),
            home: const AudioSearchScreen(),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.byType(ImeBackScope), findsOneWidget);
        expect(find.text('All'), findsOneWidget);
        expect(find.text('Series'), findsOneWidget);
        expect(find.text('Tracks'), findsOneWidget);
        expect(find.text('Channels'), findsOneWidget);
        expect(find.byIcon(Icons.arrow_back), findsNothing);
      },
    );
  });
}

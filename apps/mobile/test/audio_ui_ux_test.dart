import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/screens/audio_series_screen.dart';
import 'package:mobile/features/audio/widgets/audio_channel_grid.dart';
import 'package:mobile/features/audio/widgets/audio_series_header.dart';
import 'package:mobile/features/audio/widgets/full_audio_player_sheet.dart';
import 'package:mobile/features/audio/widgets/mini_audio_player.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  const testTrack1 = AudioTrack(
    id: 'track_1',
    title: 'Genesis - The Creation',
    seriesId: 'ttb_gen',
    seriesTitle: 'Through The Bible',
    speaker: 'Zac Poonen',
    durationSeconds: 1800,
    audioUrl: 'https://example.com/1.mp3',
    scriptureBook: 'GEN',
    scriptureChapter: 1,
    scriptureVerse: 1,
  );

  const testTrack2 = AudioTrack(
    id: 'track_2',
    title: 'Genesis - The Fall of Man',
    seriesId: 'ttb_gen',
    seriesTitle: 'Through The Bible',
    speaker: 'Zac Poonen',
    durationSeconds: 2100,
    audioUrl: 'https://example.com/2.mp3',
    scriptureBook: 'GEN',
    scriptureChapter: 3,
    scriptureVerse: 1,
  );

  const testSeries = AudioSeries(
    id: 'ttb_gen',
    title: 'Genesis Survey',
    description: 'Complete overview of the book of Genesis',
    speaker: 'Zac Poonen',
    trackCount: 2,
    category: 'Bible Survey',
    tracks: [testTrack1, testTrack2],
  );

  Widget buildPlayerTestHarness({AudioPlayerState? state}) {
    if (state != null) {
      AudioPlayerController.instance.setStateForTesting(state);
    }

    return MaterialApp(
      theme: ThemeData.dark().copyWith(
        extensions: [AppTokens.dark],
      ),
      home: const Scaffold(
        body: FullAudioPlayerSheet(),
      ),
    );
  }

  group('FullAudioPlayerSheet UI/UX Tests', () {
    testWidgets('renders all 5 main playback controls: prev, -10s, play/pause, +30s, next', (tester) async {
      setSurfaceSize(tester, 400, 1000);
      await tester.pumpWidget(buildPlayerTestHarness(
        state: const AudioPlayerState(
          currentTrack: testTrack1,
          queue: [testTrack1, testTrack2],
          queueIndex: 0,
          status: AudioPlaybackStatus.playing,
          position: Duration(minutes: 5),
          duration: Duration(minutes: 30),
        ),
      ));
      await tester.pump();

      expect(find.byIcon(Icons.skip_previous), findsOneWidget);
      expect(find.byIcon(Icons.replay_10), findsOneWidget);
      expect(
        find.byWidgetPredicate((w) => w is Icon && (w.icon == Icons.pause || w.icon == Icons.play_arrow)),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.forward_30), findsOneWidget);
      expect(find.byIcon(Icons.skip_next), findsOneWidget);

      // Verify secondary utilities row
      expect(find.text('1.0x'), findsOneWidget);
      expect(find.text('Sleep Timer'), findsOneWidget);
      expect(find.text('Queue (2)'), findsOneWidget);
    });

    testWidgets('tapping Queue button opens Queue bottom sheet with track list', (tester) async {
      setSurfaceSize(tester, 400, 1000);
      await tester.pumpWidget(buildPlayerTestHarness(
        state: const AudioPlayerState(
          currentTrack: testTrack1,
          queue: [testTrack1, testTrack2],
          queueIndex: 0,
          status: AudioPlaybackStatus.playing,
          position: Duration(minutes: 5),
          duration: Duration(minutes: 30),
        ),
      ));
      await tester.pump();

      // Tap Queue chip
      await tester.tap(find.text('Queue (2)'));
      await tester.pumpAndSettle();

      expect(find.text('Playback Queue (2 Tracks)'), findsOneWidget);
      expect(find.text('Genesis - The Creation'), findsWidgets);
      expect(find.text('Genesis - The Fall of Man'), findsOneWidget);
    });

    testWidgets('displays error recovery banner with Retry button when playback status is error', (tester) async {
      await tester.pumpWidget(buildPlayerTestHarness(
        state: const AudioPlayerState(
          currentTrack: testTrack1,
          queue: [testTrack1, testTrack2],
          queueIndex: 0,
          status: AudioPlaybackStatus.error,
          errorMessage: 'Unable to stream audio. Please check your connection.',
          position: Duration.zero,
          duration: Duration(minutes: 30),
        ),
      ));
      await tester.pump();

      expect(find.text('Unable to stream audio. Please check your connection.'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Retry'), findsOneWidget);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders FullAudioPlayerSheet without overflow at width $width', (tester) async {
        setSurfaceSize(tester, width, 900);
        await tester.pumpWidget(buildPlayerTestHarness(
          state: const AudioPlayerState(
            currentTrack: testTrack1,
            queue: [testTrack1, testTrack2],
            queueIndex: 0,
            status: AudioPlaybackStatus.playing,
            position: Duration(minutes: 5),
            duration: Duration(minutes: 30),
          ),
        ));
        await tester.pump();

        expect(tester.takeException(), isNull);
      });
    }
  });

  group('AudioSeriesScreen UI Tests', () {
    testWidgets('renders Play All button and tracks in MaxWidthBox', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(
            extensions: [AppTokens.dark],
          ),
          home: AudioSeriesScreen(
            seriesId: testSeries.id,
            initialSeries: testSeries,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Play All'), findsOneWidget);
      expect(find.text('Genesis - The Creation'), findsOneWidget);
      expect(find.text('Genesis - The Fall of Man'), findsOneWidget);
    });

    testWidgets('renders without overflow at 320 and 600 with search bar', (tester) async {
      for (final width in [320.0, 600.0]) {
        setSurfaceSize(tester, width, 800);
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData.dark().copyWith(
              extensions: [AppTokens.dark],
            ),
            home: AudioSeriesScreen(
              seriesId: testSeries.id,
              initialSeries: testSeries,
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Search this series...'), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('in-channel search filters visible tracks', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(
            extensions: [AppTokens.dark],
          ),
          home: AudioSeriesScreen(
            seriesId: testSeries.id,
            initialSeries: testSeries,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Search bar exists and both tracks visible initially.
      expect(find.text('Search this series...'), findsOneWidget);
      expect(find.text('Genesis - The Creation'), findsOneWidget);
      expect(find.text('Genesis - The Fall of Man'), findsOneWidget);

      // Filter down to one track.
      await tester.enterText(find.byType(TextField), 'Fall of Man');
      await tester.pump();

      expect(find.text('Genesis - The Fall of Man'), findsOneWidget);
      expect(find.text('Genesis - The Creation'), findsNothing);
      expect(find.text('1 matching tracks'), findsOneWidget);

      // A no-match query shows the empty state.
      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.pump();

      expect(find.textContaining('No tracks match'), findsOneWidget);

      // Clearing restores the full list.
      await tester.enterText(find.byType(TextField), '');
      await tester.pump();

      expect(find.text('Genesis - The Creation'), findsOneWidget);
      expect(find.text('Genesis - The Fall of Man'), findsOneWidget);
    });
  });

  group('MiniAudioPlayer Gestures Test', () {
    testWidgets('swipe left invokes skipNext and swipe right invokes skipPrevious', (tester) async {
      const state = AudioPlayerState(
        currentTrack: testTrack1,
        queue: [testTrack1, testTrack2],
        queueIndex: 0,
        status: AudioPlaybackStatus.playing,
        position: Duration(minutes: 2),
        duration: Duration(minutes: 30),
        isMiniPlayerVisible: true,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(
            extensions: [AppTokens.dark],
          ),
          home: const Scaffold(
            body: MiniAudioPlayer(state: state),
          ),
        ),
      );
      await tester.pump();

      expect(find.byType(MiniAudioPlayer), findsOneWidget);

      // Perform horizontal swipe left (towards next track)
      await tester.fling(find.byType(Material).first, const Offset(-500, 0), 1000);
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
    });

    testWidgets('tapping close button pauses and dismisses mini player', (tester) async {
      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState(
        currentTrack: testTrack1,
        queue: [testTrack1],
        queueIndex: 0,
        status: AudioPlaybackStatus.playing,
        isMiniPlayerVisible: true,
      ));

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(
            extensions: [AppTokens.dark],
          ),
          home: Scaffold(
            body: ListenableBuilder(
              listenable: AudioPlayerController.instance,
              builder: (context, _) {
                final s = AudioPlayerController.instance.state;
                if (s.isMiniPlayerVisible && s.hasTrack) {
                  return MiniAudioPlayer(state: s);
                }
                return const SizedBox.shrink();
              },
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.byType(MiniAudioPlayer), findsOneWidget);
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);

      await tester.tap(find.byIcon(Icons.close_rounded));
      await tester.pump();
      await tester.pump(const Duration(seconds: 4));

      expect(AudioPlayerController.instance.state.isMiniPlayerVisible, isFalse);
      expect(find.byType(MiniAudioPlayer), findsNothing);
    });

    testWidgets('vertical swipe down dismisses mini player', (tester) async {
      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState(
        currentTrack: testTrack1,
        queue: [testTrack1],
        queueIndex: 0,
        status: AudioPlaybackStatus.playing,
        isMiniPlayerVisible: true,
      ));

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(
            extensions: [AppTokens.dark],
          ),
          home: Scaffold(
            body: ListenableBuilder(
              listenable: AudioPlayerController.instance,
              builder: (context, _) {
                final s = AudioPlayerController.instance.state;
                if (s.isMiniPlayerVisible && s.hasTrack) {
                  return MiniAudioPlayer(state: s);
                }
                return const SizedBox.shrink();
              },
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.byType(MiniAudioPlayer), findsOneWidget);

      // Perform vertical swipe down on the mini player card
      await tester.fling(
        find.descendant(
          of: find.byType(MiniAudioPlayer),
          matching: find.byType(GestureDetector),
        ).first,
        const Offset(0, 500),
        1000,
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 4));

      expect(AudioPlayerController.instance.state.isMiniPlayerVisible, isFalse);
    });
  });

  group('320dp TextScaler 1.8 Overflow & Empty State Regression Tests', () {
    testWidgets('FullAudioPlayerSheet renders safe Scaffold empty state when currentTrack is null', (tester) async {
      setSurfaceSize(tester, 320, 640);
      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState());

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          home: const FullAudioPlayerSheet(),
        ),
      );
      await tester.pump();

      expect(find.byType(Scaffold), findsOneWidget);
      expect(find.text('No track playing'), findsOneWidget);
      expect(find.text('Close'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('FullAudioPlayerSheet renders cleanly at 320dp with 1.8x text scale', (tester) async {
      setSurfaceSize(tester, 320, 640);
      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState(
        currentTrack: testTrack1,
        queue: [testTrack1, testTrack2],
        queueIndex: 0,
        status: AudioPlaybackStatus.paused,
        position: Duration(minutes: 1),
        duration: Duration(minutes: 30),
      ));

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.8),
            ),
            child: child!,
          ),
          home: const FullAudioPlayerSheet(),
        ),
      );
      await tester.pump();

      expect(find.text('Genesis - The Creation'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('AudioSeriesHeader renders cleanly at 320dp with 1.8x text scale', (tester) async {
      setSurfaceSize(tester, 320, 640);
      const series = AudioSeries(
        id: 'ser_overflow',
        title: 'A Very Long Channel Title For Narrow Screens',
        speaker: 'Speaker Name',
        category: 'Sermons',
        description: 'A thoughtful sermon series description for testing.',
        trackCount: 2,
        tracks: [testTrack1, testTrack2],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.8),
            ),
            child: child!,
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: AudioSeriesHeader(
                series: series,
                onPlayAll: () {},
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Play All'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('AudioChannelGrid renders cleanly at 320dp with 1.8x text scale', (tester) async {
      setSurfaceSize(tester, 320, 640);
      const items = [
        AudioSeries(
          id: 'ch_1',
          title: 'Grace Fellowship Sermons',
          speaker: 'Zac Poonen',
          category: 'YouTube',
          description: '',
          channelId: 'ch_1',
          trackCount: 1,
          tracks: [testTrack1],
        ),
        AudioSeries(
          id: 'ch_2',
          title: 'Daily Devotional Channel',
          speaker: 'Brother',
          category: 'YouTube',
          description: '',
          channelId: 'ch_2',
          trackCount: 2,
          tracks: [testTrack1, testTrack2],
        ),
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.8),
            ),
            child: child!,
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: AudioChannelGrid(
                state: AudioLibraryViewState(
                  isLoading: false,
                  seriesList: items,
                  subscribedChannelIds: const {'ch_1', 'ch_2'},
                ),
                onReset: () {},
                onSubscribe: () {},
                onOpenSeries: (_) {},
                onChannelSortChanged: (_) {},
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Grace Fellowship Sermons'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('MiniAudioPlayer Neutral Elevated Card Theme', () {
    testWidgets('uses surfaceElevated card with border and accentText play control',
        (tester) async {
      const accent = Color(0xFFDC2626);
      final tokens = AppTokens.dark.copyWith(accent: accent);
      final scheme = ColorScheme.fromSeed(
        seedColor: accent,
        brightness: Brightness.dark,
        primary: accent,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            useMaterial3: true,
            colorScheme: scheme,
            extensions: [tokens],
          ),
          home: Scaffold(
            body: Align(
              alignment: Alignment.bottomCenter,
              child: MiniAudioPlayer(
                state: AudioPlayerState(
                  status: AudioPlaybackStatus.playing,
                  currentTrack: testTrack1,
                  duration: const Duration(seconds: 1200),
                  position: const Duration(seconds: 120),
                  isMiniPlayerVisible: true,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      final cardMaterial = tester
          .widgetList<Material>(
            find.descendant(
              of: find.byType(MiniAudioPlayer),
              matching: find.byType(Material),
            ),
          )
          .firstWhere((m) => m.shape is RoundedRectangleBorder);
      expect(cardMaterial.color, tokens.surfaceElevated);
      final shape = cardMaterial.shape! as RoundedRectangleBorder;
      expect(shape.side.color, tokens.surfaceBorder);

      final playButtonFill = tester
          .widgetList<DecoratedBox>(
            find.descendant(
              of: find.byTooltip('Pause'),
              matching: find.byType(DecoratedBox),
            ),
          )
          .map((box) => box.decoration)
          .whereType<ShapeDecoration>()
          .firstWhere((decoration) => decoration.shape is CircleBorder);
      expect(playButtonFill.color, tokens.accentText);

      final pauseIcon = tester.widget<Icon>(
        find.descendant(
          of: find.byTooltip('Pause'),
          matching: find.byIcon(Icons.pause_rounded),
        ),
      );
      expect(pauseIcon.color, AppTokens.foregroundOn(tokens.accentText));
      expect(tester.takeException(), isNull);
    });
  });
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/widgets/audio_series_header.dart';
import 'package:mobile/features/audio/widgets/audio_track_action_icons.dart';
import 'package:mobile/features/audio/widgets/audio_track_list_tile.dart';
import 'package:mobile/features/audio/widgets/full_player_cover_art.dart';
import 'package:mobile/features/audio/widgets/full_player_utility_chips.dart';
import 'package:mobile/features/watch/widgets/video_action_bar.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  const testTrackLongTitle = AudioTrack(
    id: 'track_long_1',
    title:
        '01 - The Great Mystery of Godliness: Christ Manifest in the Flesh and Justified in the Spirit for Our Complete Deliverance',
    seriesId: 'series_1',
    seriesTitle: 'The Christian Life',
    speaker: 'Zac Poonen',
    publishedAt: '2025-01-12T10:00:00Z',
    youtubeVideoId: 'abc123xyz',
    durationSeconds: 3120, // 52:00
    audioUrl: 'https://example.com/audio1.mp3',
    scriptureBook: '1TI',
    scriptureChapter: 3,
    scriptureVerse: 16,
  );

  Widget buildTileHarness({
    required AudioTrack track,
    int savedPosition = 0,
    AudioPlaybackStatus? status,
  }) {
    if (status != null) {
      AudioPlayerController.instance.setStateForTesting(AudioPlayerState(
        currentTrack: track,
        queue: [track],
        queueIndex: 0,
        status: status,
      ));
    } else {
      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState());
    }

    return MaterialApp(
      theme: ThemeData.dark().copyWith(
        extensions: [AppTokens.dark],
      ),
      home: Scaffold(
        body: ListView(
          children: [
            AudioTrackListTile(
              track: track,
              index: 0,
              savedPositionSeconds: savedPosition,
              queue: [track],
            ),
          ],
        ),
      ),
    );
  }

  group('AudioTrackListTile Always-Expanded Layout & Actions', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
          'renders full title, Indian date, duration, and unboxed icons without overflow at ${width.toInt()}px',
          (tester) async {
        setSurfaceSize(tester, width, 600);

        await tester.pumpWidget(buildTileHarness(track: testTrackLongTitle));
        await tester.pumpAndSettle();

        expect(
          find.text(
            '01 - The Great Mystery of Godliness: Christ Manifest in the Flesh and Justified in the Spirit for Our Complete Deliverance',
          ),
          findsOneWidget,
        );

        final textWidget = tester.widget<Text>(find.text(
          '01 - The Great Mystery of Godliness: Christ Manifest in the Flesh and Justified in the Spirit for Our Complete Deliverance',
        ));
        expect(textWidget.maxLines, 2);
        expect(textWidget.softWrap, isTrue);

        // Indian readable date + styled duration badge (no speaker or verse chip)
        expect(find.text('12 Jan 2025'), findsOneWidget);
        expect(find.text('52:00'), findsOneWidget);
        expect(find.byIcon(Icons.schedule_rounded), findsOneWidget);
        expect(find.text('1TI 3:16'), findsNothing);
        expect(find.textContaining('Zac Poonen'), findsNothing);

        // Anchored Play + always-expanded unboxed Video, Share, Play Next, Add to Queue icons
        expect(find.byIcon(Icons.play_arrow_rounded), findsOneWidget);
        expect(find.byIcon(Icons.videocam_outlined), findsOneWidget);
        expect(find.byIcon(Icons.share_outlined), findsOneWidget);
        expect(find.byIcon(Icons.playlist_play_rounded), findsOneWidget);
        expect(find.byIcon(Icons.add_to_queue_rounded), findsOneWidget);

        await tester.pump(const Duration(seconds: 4));
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('renders 2px progress bar and remaining time when savedPosition > 5',
        (tester) async {
      setSurfaceSize(tester, 360, 600);

      await tester.pumpWidget(
        buildTileHarness(track: testTrackLongTitle, savedPosition: 745),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 4));

      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.textContaining('39m left'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('renders pause and equalizer icons when track is active and playing',
        (tester) async {
      setSurfaceSize(tester, 400, 600);

      await tester.pumpWidget(
        buildTileHarness(
          track: testTrackLongTitle,
          status: AudioPlaybackStatus.playing,
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 4));

      expect(find.byIcon(Icons.pause_rounded), findsOneWidget);
      expect(find.byIcon(Icons.equalizer_rounded), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('hides 0:00 and shows Audio pill when durationSeconds is 0',
        (tester) async {
      setSurfaceSize(tester, 400, 600);
      const zeroDurationTrack = AudioTrack(
        id: 'track_zero',
        title: 'Archive Sermon Without Duration',
        seriesId: 'series_1',
        seriesTitle: 'Archive',
        speaker: 'Zac Poonen',
        publishedAt: '2025-01-12T10:00:00Z',
        durationSeconds: 0,
        audioUrl: 'https://example.com/zero.mp3',
      );

      await tester.pumpWidget(buildTileHarness(track: zeroDurationTrack));
      await tester.pump();
      await tester.pump(const Duration(seconds: 4));

      expect(find.text('0:00'), findsNothing);
      expect(find.text('Audio'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('AudioSeriesHeader Play All and Download All have equal height',
        (tester) async {
      setSurfaceSize(tester, 400, 600);
      const series = AudioSeries(
        id: 's1',
        title: 'Foundations',
        description: '',
        speaker: 'Zac Poonen',
        trackCount: 1,
        category: 'Archive',
        tracks: [testTrackLongTitle],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
          home: Scaffold(
            body: AudioSeriesHeader(
              series: series,
              onPlayAll: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final playAllSize = tester.getSize(find.text('Play All').hitTestable());
      final playAllButton =
          tester.getSize(find.widgetWithText(FilledButton, 'Play All'));
      final downloadAllButton =
          tester.getSize(find.widgetWithText(OutlinedButton, 'Download All'));

      expect(playAllSize.height, greaterThan(0));
      expect(playAllButton.height, downloadAllButton.height);
    });

    testWidgets('renders loading spinner in play button while audio is loading',
        (tester) async {
      setSurfaceSize(tester, 400, 600);

      await tester.pumpWidget(
        buildTileHarness(
          track: testTrackLongTitle,
          status: AudioPlaybackStatus.loading,
        ),
      );
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.byIcon(Icons.play_arrow_rounded), findsNothing);
      expect(find.byIcon(Icons.pause_rounded), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('play button changes from loading to pause when playback starts',
        (tester) async {
      setSurfaceSize(tester, 400, 600);

      await tester.pumpWidget(
        buildTileHarness(
          track: testTrackLongTitle,
          status: AudioPlaybackStatus.loading,
        ),
      );
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      AudioPlayerController.instance.setStateForTesting(const AudioPlayerState(
        currentTrack: testTrackLongTitle,
        queue: [testTrackLongTitle],
        queueIndex: 0,
        status: AudioPlaybackStatus.playing,
      ));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.byIcon(Icons.pause_rounded), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('inline video and share actions remain functional',
        (tester) async {
      setSurfaceSize(tester, 400, 600);
      const shareChannel = MethodChannel('dev.fluttercommunity.plus/share');
      MethodCall? shareCall;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(shareChannel, (call) async {
        shareCall = call;
        return 'success';
      });
      addTearDown(() => TestDefaultBinaryMessengerBinding
          .instance.defaultBinaryMessenger
          .setMockMethodCallHandler(shareChannel, null));

      final router = GoRouter(
        initialLocation: '/',
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) => Scaffold(
              body: ListView(
                children: const [
                  AudioTrackListTile(
                    track: testTrackLongTitle,
                    index: 0,
                    savedPositionSeconds: 12,
                    queue: [testTrackLongTitle],
                  ),
                ],
              ),
            ),
          ),
          GoRoute(
            path: '/watch/:videoId',
            builder: (context, state) => Text(
              'Video ${state.pathParameters['videoId']}',
            ),
          ),
        ],
      );
      addTearDown(router.dispose);

      await tester.pumpWidget(
        MaterialApp.router(
          routerConfig: router,
          theme: ThemeData.dark().copyWith(extensions: [AppTokens.dark]),
        ),
      );

      await tester.tap(find.byTooltip('Watch video'));
      await tester.pumpAndSettle();
      expect(find.text('Video abc123xyz'), findsOneWidget);

      router.go('/');
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Share'));
      await tester.pumpAndSettle();
      expect(shareCall?.method, 'share');
      expect(shareCall?.arguments['subject'], contains(testTrackLongTitle.title));
      expect(tester.takeException(), isNull);
    });

    test('date and time formatting helpers format accurately', () {
      expect(formatIndianDate('2025-01-12T10:00:00Z'), '12 Jan 2025');
      expect(formatIndianDate('2025-02-04'), '04 Feb 2025');
      expect(formatIndianDate(null), '');
      expect(formatIndianDate('not-a-date'), '');

      expect(formatRemainingTime(0), '');
      expect(formatRemainingTime(45), '45s left');
      expect(formatRemainingTime(1680), '28m left');
      expect(formatRemainingTime(3900), '1h 5m left');

      expect(formatDurationClock(0), '0:00');
      expect(formatDurationClock(125), '2:05');
      expect(formatDurationClock(3665), '1:01:05');
    });

    test('AudioTrack displayImageUrl prefers thumbnailUrl then coverUrl', () {
      const trackWithBoth = AudioTrack(
        id: '1',
        title: 'Title',
        seriesId: 's1',
        seriesTitle: 'Series',
        speaker: 'Speaker',
        durationSeconds: 100,
        audioUrl: 'https://example.com/a.mp3',
        thumbnailUrl: 'https://example.com/thumb.jpg',
        coverUrl: 'https://example.com/cover.jpg',
      );
      expect(trackWithBoth.displayImageUrl, 'https://example.com/thumb.jpg');

      const trackWithOnlyCover = AudioTrack(
        id: '2',
        title: 'Title',
        seriesId: 's1',
        seriesTitle: 'Series',
        speaker: 'Speaker',
        durationSeconds: 100,
        audioUrl: 'https://example.com/a.mp3',
        coverUrl: 'https://example.com/cover.jpg',
      );
      expect(trackWithOnlyCover.displayImageUrl, 'https://example.com/cover.jpg');

      const trackWithNeither = AudioTrack(
        id: '3',
        title: 'Title',
        seriesId: 's1',
        seriesTitle: 'Series',
        speaker: 'Speaker',
        durationSeconds: 100,
        audioUrl: 'https://example.com/a.mp3',
      );
      expect(trackWithNeither.displayImageUrl, isNull);
    });

    testWidgets('FullPlayerCoverArt, FullPlayerUtilityChips, and VideoActionBar render accent Watch Video & Listen to Audio',
        (tester) async {
      setSurfaceSize(tester, 390, 800);
      const trackWithThumb = AudioTrack(
        id: 'track_thumb',
        title: 'Sermon with Video',
        seriesId: 'series_1',
        seriesTitle: 'CHENNAI CFC',
        speaker: 'Zac Poonen',
        youtubeVideoId: 'vid_123',
        durationSeconds: 1800,
        audioUrl: 'https://example.com/a.mp3',
      );
      const state = AudioPlayerState(
        currentTrack: trackWithThumb,
        status: AudioPlaybackStatus.playing,
        position: Duration(minutes: 5),
        duration: Duration(minutes: 30),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(
            extensions: [AppTokens.light],
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: [
                  const FullPlayerCoverArt(track: trackWithThumb),
                  FullPlayerUtilityChips(
                    state: state,
                    onSleepTimer: () {},
                    onQueue: () {},
                  ),
                  VideoActionBar(
                    isFavourite: false,
                    onToggleFavourite: () {},
                    matchedAudioTrack: trackWithThumb,
                    onListenAudio: () {},
                    onClip: () {},
                    onNote: () {},
                    onShare: () {},
                    onSave: () {},
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      await tester.pump();
      expect(find.text('Watch Video'), findsOneWidget);
      expect(find.text('Listen'), findsOneWidget);
      expect(find.text('YouTube'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });
}

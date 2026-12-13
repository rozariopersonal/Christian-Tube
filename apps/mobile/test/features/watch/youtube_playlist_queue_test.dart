import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/features/watch/video_player_screen.dart';
import 'package:mobile/features/watch/widgets/youtube_playlist_widget.dart';
import 'package:mobile/shared/ui/recommendation_video_card.dart';
import 'package:mobile/shared/ui/video_options_bottom_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

Video _makeVideo(
  String id, {
  String? title,
  String? channelTitle,
}) {
  return Video(
    id: id,
    title: title ?? 'Video $id',
    description: 'Description for $id',
    thumbnailUrl: '',
    channelId: 'ch-$id',
    channelTitle: channelTitle ?? 'Channel $id',
    publishedAt: DateTime(2026, 1, 1),
    duration: '12:34',
  );
}

ThemeData _testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void _setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late VideoQueueController queueController;
  late PlaylistService playlistService;
  late List<Video> sampleVideos;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    queueController = VideoQueueController();
    playlistService = PlaylistService.forTesting(userId: 'test_user');
    sampleVideos = [
      _makeVideo('v1', title: 'First Sermon on Grace'),
      _makeVideo('v2', title: 'Second Teaching on Faith'),
      _makeVideo(
        'v3',
        title:
            'A Very Long Sermon Title That Must Ellipsize Cleanly Without Overflowing Narrow 320dp Viewports',
        channelTitle: 'A Very Long Channel Name That Also Ellipsizes Cleanly',
      ),
    ];

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      return null;
    });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
    queueController.dispose();
    playlistService.dispose();
  });

  group('YouTubePlaylistWidget queue callbacks & responsiveness', () {
    testWidgets('renders Save, Clear, and per-row remove buttons and fires callbacks',
        (tester) async {
      var cleared = false;
      var saved = false;
      int? removedIndex;
      int? selectedIndex;

      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: YouTubePlaylistWidget(
                title: 'Play Now',
                playlist: sampleVideos,
                currentIndex: 0,
                onSelectVideo: (i) => selectedIndex = i,
                onPrevious: () {},
                onNext: () {},
                loopMode: PlaylistLoopMode.off,
                onToggleLoop: (_) {},
                isShuffle: false,
                onToggleShuffle: () {},
                isAutoplay: true,
                onToggleAutoplay: (_) {},
                onRemoveVideo: (i) => removedIndex = i,
                onClear: () => cleared = true,
                onSaveAsPlaylist: () => saved = true,
              ),
            ),
          ),
        ),
      );

      final playlistSaveFinder = find.descendant(
        of: find.byType(YouTubePlaylistWidget),
        matching: find.text('Save'),
      );
      expect(find.text('Play Now'), findsOneWidget);
      expect(find.text('Video 1 of 3'), findsOneWidget);
      expect(playlistSaveFinder, findsOneWidget);
      expect(find.text('Clear'), findsOneWidget);

      await tester.tap(find.text('Save'));
      await tester.pump();
      expect(saved, isTrue);

      await tester.tap(find.text('Clear'));
      await tester.pump();
      expect(cleared, isTrue);

      // Expand the playlist rows
      await tester.tap(find.text('Play Now'));
      await tester.pumpAndSettle();

      expect(find.byTooltip('Remove from queue'), findsNWidgets(3));
      await tester.tap(find.byTooltip('Remove from queue').at(1));
      await tester.pump();
      expect(removedIndex, 1);

      await tester.tap(find.text('Second Teaching on Faith'));
      await tester.pump();
      expect(selectedIndex, 1);
    });

    testWidgets('omits Save, Clear, and remove buttons when callbacks are null',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: YouTubePlaylistWidget(
                title: 'Static Playlist',
                playlist: sampleVideos,
                currentIndex: 0,
                onSelectVideo: (_) {},
                onPrevious: () {},
                onNext: () {},
                loopMode: PlaylistLoopMode.off,
                onToggleLoop: (_) {},
                isShuffle: false,
                onToggleShuffle: () {},
                isAutoplay: true,
                onToggleAutoplay: (_) {},
              ),
            ),
          ),
        ),
      );

      expect(find.text('Save'), findsNothing);
      expect(find.text('Clear'), findsNothing);

      await tester.tap(find.text('Static Playlist'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Remove from queue'), findsNothing);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}px',
          (tester) async {
        _setSurfaceSize(tester, width, 900);

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            home: Scaffold(
              body: SingleChildScrollView(
                child: YouTubePlaylistWidget(
                  title: 'Play Now',
                  playlist: sampleVideos,
                  currentIndex: 0,
                  onSelectVideo: (_) {},
                  onPrevious: () {},
                  onNext: () {},
                  loopMode: PlaylistLoopMode.off,
                  onToggleLoop: (_) {},
                  isShuffle: false,
                  onToggleShuffle: () {},
                  isAutoplay: true,
                  onToggleAutoplay: (_) {},
                  onRemoveVideo: (_) {},
                  onClear: () {},
                  onSaveAsPlaylist: () {},
                ),
              ),
            ),
          ),
        );

        expect(tester.takeException(), isNull);

        // Expand and verify zero overflow with rows + remove buttons
        await tester.tap(find.text('Play Now'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('VideoPlayerScreen & VideoQueueController synchronization', () {
    Widget buildPlayerScreen(Video initialVideo, {List<Video>? staticPlaylist}) {
      return MaterialApp(
        theme: _testTheme(),
        home: VideoPlayerScreen(
          videoId: initialVideo.id,
          initialVideo: initialVideo,
          playlist: staticPlaylist,
          playlistTitle: staticPlaylist != null ? 'My Static Playlist' : null,
          queueController: queueController,
          playlistService: playlistService,
        ),
      );
    }

    testWidgets(
        'binds to VideoQueueController when no static playlist is passed and syncs Next/Prev/Select',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      queueController.setQueue(sampleVideos, initialIndex: 0);

      await tester.pumpWidget(buildPlayerScreen(sampleVideos[0]));
      await tester.pump(const Duration(milliseconds: 100));

      final playlistSaveFinder = find.descendant(
        of: find.byType(YouTubePlaylistWidget),
        matching: find.text('Save'),
      );
      expect(find.text('Play Now'), findsOneWidget);
      expect(find.text('Video 1 of 3'), findsOneWidget);
      expect(playlistSaveFinder, findsOneWidget);
      expect(find.text('Clear'), findsOneWidget);

      // Tap Next in YouTubePlaylistWidget
      await tester.ensureVisible(find.byIcon(Icons.skip_next));
      await tester.tap(find.byIcon(Icons.skip_next));
      await tester.pump(const Duration(milliseconds: 100));

      expect(queueController.state.currentIndex, 1);
      expect(find.text('Video 2 of 3'), findsOneWidget);
      expect(find.text('Second Teaching on Faith'), findsWidgets);

      // Tap Previous in YouTubePlaylistWidget
      await tester.ensureVisible(find.byIcon(Icons.skip_previous));
      await tester.tap(find.byIcon(Icons.skip_previous));
      await tester.pump(const Duration(milliseconds: 100));

      expect(queueController.state.currentIndex, 0);
      expect(find.text('Video 1 of 3'), findsOneWidget);

      // External queue update (e.g. selectAt) updates VideoPlayerScreen
      queueController.selectAt(2);
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Video 3 of 3'), findsOneWidget);
    });

    testWidgets('Back restores the previous watch route and queue selection',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      final previous = sampleVideos[0];
      final next = sampleVideos[1];
      queueController.playNow(previous);
      final router = GoRouter(
        initialLocation: '/watch/v1',
        routes: [
          GoRoute(
            path: '/watch/:id',
            builder: (context, state) {
              final id = state.pathParameters['id']!;
              final extra = state.extra as Map<String, dynamic>?;
              final video = sampleVideos.firstWhere((video) => video.id == id);
              return Scaffold(
                body: Stack(
                  children: [
                    VideoPlayerScreen(
                      videoId: id,
                      initialVideo: video,
                      playNow: extra?['playNow'] == true,
                      queueController: queueController,
                      playlistService: playlistService,
                    ),
                    Positioned(
                      right: 0,
                      child: TextButton(
                        onPressed: () => VideoOptionsBottomSheet.show(
                          context,
                          video: next,
                          queueController: queueController,
                          playlistService: playlistService,
                        ),
                        child: const Text('Open video options'),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      );
      addTearDown(router.dispose);

      await tester.pumpWidget(
        MaterialApp.router(theme: _testTheme(), routerConfig: router),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Open video options'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ListTile, 'Play Now'));
      await tester.pumpAndSettle();

      expect(queueController.state.currentVideo?.id, next.id);
      expect(find.text(next.title), findsWidgets);
      expect(find.byType(VideoPlayerScreen, skipOffstage: false), findsNWidgets(2));

      router.pop();
      await tester.pumpAndSettle();

      expect(queueController.state.currentVideo?.id, previous.id);
      expect(find.text(previous.title), findsWidgets);
      expect(find.text(next.title), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Loop Video keeps the current video after Play Now or countdown',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      final current = sampleVideos[0];
      queueController.setQueue(sampleVideos);
      await tester.pumpWidget(buildPlayerScreen(current));
      await tester.pumpAndSettle();

      tester.widget<YouTubePlaylistWidget>(find.byType(YouTubePlaylistWidget))
          .onToggleLoop(PlaylistLoopMode.one);
      await tester.pumpAndSettle();

      final dynamic player = tester.widget(find.byWidgetPredicate(
        (widget) => widget.runtimeType.toString() == '_MobileVideoPlayerWrapper',
      ));
      await player.onEnded();
      await tester.pump();
      final playNow = find.widgetWithText(FilledButton, 'Play now');
      final countdown = find.ancestor(of: playNow, matching: find.byType(Column));
      expect(
        find.descendant(of: countdown.first, matching: find.text(current.title)),
        findsOneWidget,
      );
      await tester.tap(playNow);
      await tester.pumpAndSettle();
      expect(queueController.state.currentVideo?.id, current.id);

      await player.onEnded();
      for (var second = 0; second < 5; second++) {
        await tester.pump(const Duration(seconds: 1));
      }
      expect(queueController.state.currentVideo?.id, current.id);
      expect(find.widgetWithText(FilledButton, 'Play now'), findsNothing);
    });

    testWidgets('removes item from queue and gracefully detaches on Clear',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      queueController.setQueue(sampleVideos, initialIndex: 0);

      await tester.pumpWidget(buildPlayerScreen(sampleVideos[0]));
      await tester.pump(const Duration(milliseconds: 100));

      // Expand Play Now queue
      await tester.ensureVisible(find.text('Play Now'));
      await tester.tap(find.text('Play Now'));
      await tester.pumpAndSettle();

      // Remove second video
      await tester.tap(find.byTooltip('Remove from queue').at(1));
      await tester.pump(const Duration(milliseconds: 100));

      expect(queueController.state.count, 2);
      expect(find.text('Video 1 of 2'), findsOneWidget);

      // Tap Clear -> detaches from queue mode
      await tester.ensureVisible(find.text('Clear'));
      await tester.tap(find.text('Clear'));
      await tester.pump(const Duration(milliseconds: 100));

      expect(queueController.state.hasQueue, isFalse);
      expect(find.text('Play Now'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Save button opens dialog and saves queue via PlaylistService',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      queueController.setQueue(sampleVideos, initialIndex: 0);

      await tester.pumpWidget(buildPlayerScreen(sampleVideos[0]));
      await tester.pump(const Duration(milliseconds: 100));

      final playlistSaveFinder = find.descendant(
        of: find.byType(YouTubePlaylistWidget),
        matching: find.text('Save'),
      );
      await tester.ensureVisible(playlistSaveFinder);
      await tester.tap(playlistSaveFinder);
      await tester.pumpAndSettle();

      expect(find.text('Save Queue as Playlist'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Sunday Queue');
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();

      expect(playlistService.playlists.length, 1);
      expect(playlistService.playlists.first.title, 'Sunday Queue');
      expect(playlistService.playlists.first.videoCount, 3);
    });

    testWidgets('does not bind to queue when static playlist is provided',
        (tester) async {
      _setSurfaceSize(tester, 400, 900);
      queueController.setQueue(sampleVideos, initialIndex: 0);

      await tester.pumpWidget(
        buildPlayerScreen(
          sampleVideos[0],
          staticPlaylist: sampleVideos.take(2).toList(),
        ),
      );
      await tester.pump(const Duration(milliseconds: 100));

      final playlistSaveFinder = find.descendant(
        of: find.byType(YouTubePlaylistWidget),
        matching: find.text('Save'),
      );
      expect(find.text('My Static Playlist'), findsOneWidget);
      expect(find.text('Play Now'), findsNothing);
      expect(playlistSaveFinder, findsNothing);
      expect(find.text('Clear'), findsNothing);
    });

    testWidgets(
        'mobile compact scrolls player inside CustomScrollView and dragging expanded queue scrolls page',
        (tester) async {
      _setSurfaceSize(tester, 390, 844);
      final longQueue = List.generate(
        10,
        (i) => Video(
          id: 'vq_$i',
          title: 'Queue Video $i',
          thumbnailUrl: 'https://example.com/$i.jpg',
          channelTitle: 'Grace Church',
          channelId: 'ch_1',
          viewCount: 100 + i,
          publishedAt: DateTime.now(),
          duration: '10:00',
        ),
      );
      queueController.setQueue(longQueue, initialIndex: 0);

      await tester.pumpWidget(buildPlayerScreen(longQueue[0]));
      await tester.pump(const Duration(milliseconds: 100));

      final playlistWidget = tester.widget<YouTubePlaylistWidget>(
        find.byType(YouTubePlaylistWidget),
      );
      expect(playlistWidget.scrollableList, isFalse);

      // Expand the Play Now queue.
      await tester.ensureVisible(find.text('Play Now'));
      await tester.tap(find.text('Play Now'));
      await tester.pumpAndSettle();

      // Inner ListView uses NeverScrollableScrollPhysics so it does not trap scroll.
      final queueListView = tester.widget<ListView>(
        find.descendant(
          of: find.byType(YouTubePlaylistWidget),
          matching: find.byType(ListView),
        ),
      );
      expect(queueListView.physics, isA<NeverScrollableScrollPhysics>());

      // Record player top position and CustomScrollView offset before drag.
      final playerTopBefore =
          tester.getTopLeft(find.byType(AspectRatio).first).dy;
      final scrollViewFinder = find.byType(CustomScrollView);
      expect(scrollViewFinder, findsOneWidget);
      final scrollableState = tester.state<ScrollableState>(
        find.descendant(
          of: scrollViewFinder,
          matching: find.byType(Scrollable),
        ).first,
      );
      final offsetBefore = scrollableState.position.pixels;

      // Drag upward starting on an expanded queue item: page and player scroll together.
      await tester.drag(find.text('Queue Video 1'), const Offset(0, -250));
      await tester.pumpAndSettle();

      expect(scrollableState.position.pixels, greaterThan(offsetBefore));
      expect(
        tester.getTopLeft(find.byType(AspectRatio).first).dy,
        lessThan(playerTopBefore),
      );
      expect(tester.takeException(), isNull);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
          'renders expanded Play Queue without overflow at $width logical px',
          (tester) async {
        _setSurfaceSize(tester, width, width > 800 ? 900 : 700);
        queueController.setQueue(sampleVideos, initialIndex: 0);

        await tester.pumpWidget(buildPlayerScreen(sampleVideos[0]));
        await tester.pump(const Duration(milliseconds: 100));

        await tester.ensureVisible(find.text('Play Now'));
        await tester.tap(find.text('Play Now'));
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
      });
    }

    testWidgets(
        'mobile compact virtualizes related videos with SliverList and shows caught-up footer',
        (tester) async {
      _setSurfaceSize(tester, 390, 844);
      final related = [
        _makeVideo('rel_1', title: 'Related Teaching One'),
        _makeVideo('rel_2', title: 'Related Teaching Two'),
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: VideoPlayerScreen(
            videoId: sampleVideos[0].id,
            initialVideo: sampleVideos[0],
            queueController: queueController,
            playlistService: playlistService,
            initialRelatedVideos: related,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 200));

      expect(find.byType(SliverList), findsOneWidget);

      await tester.drag(find.byType(CustomScrollView), const Offset(0, -350));
      await tester.pumpAndSettle();

      expect(find.byType(RecommendationVideoCard), findsNWidgets(2));
      expect(find.text('Related Teaching One'), findsOneWidget);
      expect(find.text('You’re all caught up'), findsOneWidget);

      await tester.tap(find.text('Related Teaching One'));
      await tester.pump(const Duration(milliseconds: 200));
      expect(tester.takeException(), isNull);
    });
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/features/watch/widgets/video_queue_mini_bar.dart';
import 'package:mobile/features/watch/widgets/video_queue_sheet.dart';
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
    thumbnailUrl: '',
    channelId: 'ch-$id',
    channelTitle: channelTitle ?? 'Channel $id',
    publishedAt: DateTime(2026, 1, 1),
    duration: '12:34',
  );
}

Widget _buildRouterApp({
  required Widget home,
  void Function(String id, Object? extra)? onWatchRoute,
}) {
  final router = GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (_, __) => home,
      ),
      GoRoute(
        path: '/watch/:id',
        builder: (_, state) {
          final id = state.pathParameters['id'] ?? '';
          onWatchRoute?.call(id, state.extra);
          return Scaffold(body: Text('Watch:$id'));
        },
      ),
    ],
  );

  return MaterialApp.router(
    theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
    routerConfig: router,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late VideoQueueController controller;
  late PlaylistService playlistService;
  late Video v1;
  late Video v2;
  late Video v3;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    controller = VideoQueueController();
    playlistService = PlaylistService.forTesting(userId: 'test_user');
    v1 = _makeVideo('v1', title: 'First Sermon on Grace');
    v2 = _makeVideo('v2', title: 'Second Teaching on Faith');
    v3 = _makeVideo(
      'v3',
      title: 'A Very Long Video Title That Should Ellipsize Cleanly Without Overflowing Narrow Viewports',
    );
  });

  tearDown(() {
    controller.dispose();
    playlistService.dispose();
  });

  group('VideoOptionsBottomSheet queue actions', () {
    testWidgets('Play Now closes the sheet and passes a queue request to watch',
        (tester) async {
      String? pushedId;
      Object? pushedExtra;

      await tester.pumpWidget(
        _buildRouterApp(
          onWatchRoute: (id, extra) {
            pushedId = id;
            pushedExtra = extra;
          },
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => VideoOptionsBottomSheet.show(
                  context,
                  video: v1,
                  queueController: controller,
                  playlistService: playlistService,
                ),
                child: const Text('Options'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Options'));
      await tester.pumpAndSettle();

      expect(find.text('Play Now'), findsOneWidget);
      expect(find.text('Play Next'), findsOneWidget);
      expect(find.text('Add to Queue'), findsOneWidget);

      await tester.tap(find.text('Play Now'));
      await tester.pumpAndSettle();

      expect(controller.state.hasQueue, isFalse);
      expect(pushedId, 'v1');
      expect(pushedExtra, {'video': v1, 'playNow': true});
      expect(find.text('Watch:v1'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Play Next inserts after active item and shows snackbar',
        (tester) async {
      controller.setQueue([v1, v3]);

      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => VideoOptionsBottomSheet.show(
                  context,
                  video: v2,
                  queueController: controller,
                  playlistService: playlistService,
                ),
                child: const Text('Options'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Options'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Play Next'));
      await tester.pumpAndSettle();

      expect(controller.state.queue.map((v) => v.id), ['v1', 'v2', 'v3']);
      expect(find.text('Added to Play Next'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Add to Queue appends item and shows snackbar', (tester) async {
      controller.setQueue([v1]);

      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => VideoOptionsBottomSheet.show(
                  context,
                  video: v2,
                  queueController: controller,
                  playlistService: playlistService,
                ),
                child: const Text('Options'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Options'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add to Queue'));
      await tester.pumpAndSettle();

      expect(controller.state.queue.map((v) => v.id), ['v1', 'v2']);
      expect(find.text('Added to Play Now queue'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('VideoQueueSheet', () {
    testWidgets('supports live remove, select, clear, and Save as Playlist',
        (tester) async {
      controller.setQueue([v1, v2, v3], initialIndex: 0);
      Video? selected;

      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => showVideoQueueSheet(
                  context,
                  controller: controller,
                  playlistService: playlistService,
                  onSelectVideo: (v) => selected = v,
                ),
                child: const Text('Open Queue'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Queue'));
      await tester.pumpAndSettle();

      expect(find.text('Play Now (3)'), findsOneWidget);
      expect(find.text(v1.title), findsOneWidget);
      expect(find.text(v2.title), findsOneWidget);
      expect(find.text(v3.title), findsOneWidget);

      // Remove second item
      final removeButtons = find.byTooltip('Remove from queue');
      expect(removeButtons, findsNWidgets(3));
      await tester.tap(removeButtons.at(1));
      await tester.pumpAndSettle();

      expect(controller.state.queue.map((v) => v.id), ['v1', 'v3']);
      expect(find.text('Play Now (2)'), findsOneWidget);

      // Save as Playlist dialog (Cancel then Save)
      await tester.tap(find.text('Save as Playlist'));
      await tester.pumpAndSettle();
      expect(find.text('Save Queue as Playlist'), findsOneWidget);

      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(playlistService.playlists, isEmpty);

      await tester.tap(find.text('Save as Playlist'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Sunday Queue');
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();

      expect(playlistService.playlists.length, 1);
      expect(playlistService.playlists.first.title, 'Sunday Queue');
      expect(
        playlistService.playlists.first.videos.map((v) => v.id),
        ['v1', 'v3'],
      );
      expect(
        find.text('Saved "Sunday Queue" (2 videos)'),
        findsOneWidget,
      );

      // Select item v3
      await tester.tap(find.text(v3.title));
      await tester.pumpAndSettle();
      expect(selected?.id, 'v3');
      expect(controller.state.currentIndex, 1);

      // Re-open and Clear
      await tester.tap(find.text('Open Queue'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Clear'));
      await tester.pumpAndSettle();

      expect(controller.state.hasQueue, isFalse);
      expect(find.text('Your Play Now queue is empty'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('supports live drag reordering', (tester) async {
      controller.setQueue([v1, v2, v3], initialIndex: 0);

      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => showVideoQueueSheet(
                  context,
                  controller: controller,
                  playlistService: playlistService,
                ),
                child: const Text('Open Queue'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Queue'));
      await tester.pumpAndSettle();

      final dragHandles = find.byType(ReorderableDragStartListener);
      expect(dragHandles, findsNWidgets(3));

      final firstStart = tester.getCenter(dragHandles.first);
      final thirdTarget = tester.getCenter(dragHandles.last);
      final gesture = await tester.startGesture(firstStart);
      await tester.pump(const Duration(milliseconds: 100));
      await gesture.moveTo(Offset(thirdTarget.dx, thirdTarget.dy + 20));
      await tester.pump(const Duration(milliseconds: 100));
      await gesture.up();
      await tester.pumpAndSettle();

      expect(controller.state.queue.first.id, isNot('v1'));
      expect(tester.takeException(), isNull);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}dp',
          (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        controller.setQueue([v1, v2, v3], initialIndex: 1);

        await tester.pumpWidget(
          _buildRouterApp(
            home: Scaffold(
              body: Builder(
                builder: (context) => ElevatedButton(
                  onPressed: () => showVideoQueueSheet(
                    context,
                    controller: controller,
                    playlistService: playlistService,
                  ),
                  child: const Text('Open Queue'),
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('Open Queue'));
        await tester.pumpAndSettle();

        expect(find.text('Play Now (3)'), findsOneWidget);
        // BottomSheet can occupy the whole route; measure the painted surface.
        final surface = tester
            .element(find.text('Play Now (3)'))
            .findAncestorWidgetOfExactType<Material>()!;
        final surfaceBounds = tester.getRect(find.byWidget(surface));
        expect(surfaceBounds.width, width <= 640 ? width : 640);
        expect(surfaceBounds.center.dx, closeTo(width / 2, 0.5));
        expect(find.text('Save as Playlist'), findsOneWidget);
        expect(find.text('Clear'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('VideoQueueMiniBar', () {
    testWidgets('hides when empty or dismissed and updates live on queue actions',
        (tester) async {
      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Align(
              alignment: Alignment.bottomCenter,
              child: VideoQueueMiniBar(
                controller: controller,
                playlistService: playlistService,
              ),
            ),
          ),
        ),
      );

      expect(find.byType(InkWell), findsNothing);

      controller.setQueue([v1, v2]);
      await tester.pumpAndSettle();

      expect(find.text(v1.title), findsOneWidget);
      expect(find.text('Play Now · 1/2'), findsOneWidget);

      // Next button advances queue
      await tester.tap(find.byTooltip('Next video'));
      await tester.pumpAndSettle();

      expect(find.text(v2.title), findsOneWidget);
      expect(find.text('Play Now · 2/2'), findsOneWidget);

      // At last item, next button is disabled
      final nextBtn = tester.widget<IconButton>(
        find.ancestor(
          of: find.byIcon(Icons.skip_next_rounded),
          matching: find.byType(IconButton),
        ),
      );
      expect(nextBtn.onPressed, isNull);

      // Open queue sheet from mini-bar
      await tester.tap(find.byTooltip('Open queue'));
      await tester.pumpAndSettle();
      expect(find.text('Play Now (2)'), findsOneWidget);

      // Close sheet via barrier tap
      await tester.tapAt(const Offset(10, 10));
      await tester.pumpAndSettle();

      // Dismiss mini-bar
      await tester.tap(find.byTooltip('Dismiss queue bar'));
      await tester.pumpAndSettle();
      expect(controller.state.isMiniBarVisible, isFalse);
      expect(find.text(v2.title), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('tapping mini-bar navigates to /watch/:id', (tester) async {
      controller.setQueue([v1]);

      await tester.pumpWidget(
        _buildRouterApp(
          home: Scaffold(
            body: Align(
              alignment: Alignment.bottomCenter,
              child: VideoQueueMiniBar(
                controller: controller,
                playlistService: playlistService,
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text(v1.title));
      await tester.pumpAndSettle();

      expect(find.text('Watch:v1'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width.toInt()}dp',
          (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        controller.setQueue([v3, v1]);

        await tester.pumpWidget(
          _buildRouterApp(
            home: Scaffold(
              body: Align(
                alignment: Alignment.bottomCenter,
                child: VideoQueueMiniBar(
                  controller: controller,
                  playlistService: playlistService,
                ),
              ),
            ),
          ),
        );

        await tester.pumpAndSettle();
        expect(find.text('Play Now · 1/2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  });
}

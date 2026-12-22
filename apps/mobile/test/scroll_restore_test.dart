import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/features/playlists/services/watch_later_service.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/feed/video_feed_screen.dart';
import 'package:mobile/features/feed/video_service.dart';
import 'package:mobile/features/notifications/services/notifications_feed_service.dart';
import 'package:mobile/features/notifications/services/notification_inbox_store.dart';
import 'package:mobile/features/shorts/services/community_shorts_controller.dart';
import 'package:mobile/features/shorts/services/shorts_orchestrator_service.dart';
import 'package:mobile/features/shorts/shorts_feed_screen.dart';
import 'package:mobile/features/shorts/widgets/fullscreen_shorts_player.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _ScrollTestAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.path == '/api/videos/lookup') {
      final ids = (options.data['videoIds'] as List).cast<String>();
      return ResponseBody.fromString(jsonEncode([
        for (final id in ids)
          {
            'id': id, 'title': 'Progress $id', 'type': 'VIDEO',
            'channelId': 'ch1', 'channelTitle': 'Channel 1', 'thumbnailUrl': '',
            'duration': '5:00', 'publishedAt': '2026-01-01T00:00:00Z',
          },
      ]), 200, headers: {Headers.contentTypeHeader: [Headers.jsonContentType]});
    }
    if (options.path == '/api/notifications') {
      return ResponseBody.fromString(
        jsonEncode({'items': [{'videoId': 'new-notification'}]}),
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    }
    if (options.path.contains('/videos')) {
      final isShort = options.queryParameters['type'] == 'SHORT';
      final items = List.generate(
        14,
        (i) => {
          'id': isShort ? 'short-$i' : 'video-$i',
          'title': isShort ? 'Short $i' : 'Video $i',
          'type': isShort ? 'SHORT' : 'VIDEO',
          'videoUrl': 'https://example.com/$i.mp4',
          'channelId': 'ch1',
          'channelTitle': 'Channel 1',
          'channelAvatarUrl': '',
          'thumbnailUrl': '',
          'publishedAt': '2026-01-01T00:00:00Z',
          'duration': isShort ? '0:30' : '5:00',
          'durationSeconds': isShort ? 30 : 300,
          'viewCount': 100,
        },
      );
      return ResponseBody.fromString(
        jsonEncode(items),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode([]),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _ScrollNotificationStore implements NotificationInboxStore {
  final _snapshots = <String, String>{};

  @override
  Future<String?> read(String scope) async => _snapshots[scope];

  @override
  Future<void> write(String scope, String snapshot) async {
    _snapshots[scope] = snapshot;
  }
}

class _StubAuth extends AuthService {
  @override
  bool get isAuthenticated => false;
}

ThemeData _testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final cachedVideos = List.generate(
    14,
    (i) => {
      'id': 'video-$i',
      'title': 'Video $i',
      'type': 'VIDEO',
      'channelId': 'ch1',
      'channelTitle': 'Channel 1',
      'channelAvatarUrl': '',
      'thumbnailUrl': '',
      'publishedAt': '2026-01-01T00:00:00Z',
      'duration': '5:00',
      'viewCount': 100,
    },
  );

  setUp(() {
    SharedPreferences.setMockInitialValues({
      'subscribed_channel_ids': ['ch1'],
      'ct_cached_home_feed': jsonEncode(cachedVideos),
    });
    ShortsOrchestratorService().cancelRetryLoopForTest();
  });

  tearDown(() {
    ShortsOrchestratorService().cancelRetryLoopForTest();
  });

  testWidgets(
      'ShortsFeedScreen restores grid scroll offset after closing player',
      (tester) async {
    final adapter = _ScrollTestAdapter();
    final apiClient = ApiClient();
    apiClient.dio.httpClientAdapter = adapter;
    final channelDio = Dio()..httpClientAdapter = adapter;
    final channelService = ChannelService.forTesting(dio: channelDio);
    channelService.toggleSubscribe('ch1');

    final controller = CommunityShortsController(
      apiClient: apiClient,
      subscribedChannelIds: channelService.subscribedChannelIds,
    );

    await tester.binding.setSurfaceSize(const Size(390, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final router = GoRouter(
      initialLocation: '/shorts',
      routes: [
        GoRoute(
          path: '/shorts',
          builder: (context, state) => Scaffold(
            body: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
            ),
          ),
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp.router(
        theme: _testTheme(),
        routerConfig: router,
      ),
    );
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    final scrollable = find.descendant(
      of: find.byType(CustomScrollView),
      matching: find.byType(Scrollable),
    );
    await tester.drag(scrollable, const Offset(0, -400));
    await tester.pump(const Duration(milliseconds: 100));

    final scrolledBefore =
        tester.state<ScrollableState>(scrollable).position.pixels;
    expect(scrolledBefore, greaterThan(0));

    // Open a short in FullscreenShortsPlayer (pick one below the top filter bar)
    await tester.tap(find.text('Short 6').first);
    await tester.pump();
    // Consume InAppWebViewPlatform.instance != null in headless test VM.
    while (tester.takeException() != null) {}
    await tester.pump(const Duration(milliseconds: 350));
    while (tester.takeException() != null) {}
    expect(find.byType(FullscreenShortsPlayer), findsOneWidget);

    // Close FullscreenShortsPlayer via onClose
    final player = tester.widget<FullscreenShortsPlayer>(
      find.byType(FullscreenShortsPlayer),
    );
    player.onClose();
    await tester.pump();
    while (tester.takeException() != null) {}
    await tester.pump(const Duration(milliseconds: 350));
    while (tester.takeException() != null) {}

    final restoredScrollable = find.descendant(
      of: find.byType(CustomScrollView),
      matching: find.byType(Scrollable),
    );
    final scrolledAfter =
        tester.state<ScrollableState>(restoredScrollable).position.pixels;
    expect(scrolledAfter, closeTo(scrolledBefore, 1.0));
  });

  testWidgets('in-progress feed looks up saved videos without refetching pages',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final adapter = _ScrollTestAdapter();
    ApiClient().dio.httpClientAdapter = adapter;
    final videos = VideoService.forTesting(dio: Dio()..httpClientAdapter = adapter);
    final channels = ChannelService.forTesting(dio: Dio()..httpClientAdapter = adapter);
    final auth = AuthService(registerAsShared: false, skipInitialLoad: true);
    addTearDown(auth.dispose);
    addTearDown(channels.dispose);
    await tester.runAsync(() async {
      await UserService().clearPlaybackDataForSignOut();
      await UserService().saveVideoPosition('older', 90, durationSeconds: 300);
    });
    await tester.pumpWidget(MaterialApp(
      theme: _testTheme(),
      home: VideoFeedScreen(authService: auth, videoService: videos, channelService: channels),
    ));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    final initialFeedCalls = adapter.requests.where((r) => r.path == '/api/videos').length;
    expect(UserService().inProgressVideoIds, contains('older'));
    await tester.tap(find.text('In Progress').first);
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(adapter.requests.where((r) => r.path == '/api/videos/lookup'), hasLength(1));
    expect(adapter.requests.where((r) => r.path == '/api/videos'), hasLength(initialFeedCalls));
    expect(videos.inProgressLookupFailed, isFalse);
    expect(videos.inProgressVideos.map((v) => v.id), contains('older'));
    expect(find.text('Progress older'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() => UserService().clearPlaybackDataForSignOut());
  });

  testWidgets('video feed quick chips combine Watch Later and In Progress',
      (tester) async {
    SharedPreferences.setMockInitialValues({
      'watch_later_v1_feed-filters': jsonEncode([
        {...cachedVideos.first, 'id': 'feed-saved', 'title': 'Saved outside feed'},
        {...cachedVideos.first, 'id': 'feed-finished', 'title': 'Finished outside feed'},
      ]),
    });
    final adapter = _ScrollTestAdapter();
    ApiClient().dio.httpClientAdapter = adapter;
    final videos = VideoService.forTesting(dio: Dio()..httpClientAdapter = adapter);
    final channels = ChannelService.forTesting(dio: Dio()..httpClientAdapter = adapter);
    final watchLater = WatchLaterService.forTesting(userId: 'feed-filters');
    final auth = AuthService(registerAsShared: false, skipInitialLoad: true);
    addTearDown(auth.dispose);
    addTearDown(watchLater.dispose);
    await tester.runAsync(() async {
      await watchLater.init();
      await UserService().saveVideoPosition('feed-saved', 90, durationSeconds: 300);
      await UserService().saveVideoPosition('feed-finished', 297, durationSeconds: 300);
    });
    await tester.pumpWidget(MaterialApp(
      theme: _testTheme(),
      home: VideoFeedScreen(authService: auth, videoService: videos,
        channelService: channels, watchLaterService: watchLater),
    ));
    await tester.pump();
    expect(find.text('Favourites'), findsOneWidget);
    await tester.tap(find.text('Watch Later').first);
    await tester.pump();
    expect(find.text('Saved outside feed'), findsOneWidget);
    expect(find.text('Finished outside feed'), findsOneWidget);

    await tester.tap(find.text('In Progress').first);
    await tester.pump();
    expect(find.text('Saved outside feed'), findsOneWidget);
    expect(find.text('Finished outside feed'), findsNothing);
    expect(videos.watchStatus, 'in_progress');

    await tester.tap(find.text('Favourites'));
    await tester.pump();
    expect(videos.watchLaterOnly, isFalse);
    await tester.tap(find.text('All').first);
    await tester.pump();
    expect(videos.favouriteOnly, isFalse);
    expect(videos.watchStatus, 'all');
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox());
    // Drain the mocked initial feed request and its final zero-delay Dio task.
    await tester.pump(const Duration(milliseconds: 100));
  });

  testWidgets(
      'VideoFeedScreen preserves scroll offset across unmount and remount',
      (tester) async {
    final adapter = _ScrollTestAdapter();
    final videoDio = Dio()..httpClientAdapter = adapter;
    final channelDio = Dio()..httpClientAdapter = adapter;
    final auth = AuthService(
      registerAsShared: false,
      skipInitialLoad: true,
      initialUserForTesting: const User(
        id: 'feed-owner', email: 'reader@example.test', displayName: 'Reader',
      ),
    );
    final notificationFeed = NotificationsFeedService.forTesting(
      dio: Dio()..httpClientAdapter = adapter,
      authService: auth,
      store: _ScrollNotificationStore(),
    );
    addTearDown(notificationFeed.dispose);
    addTearDown(auth.dispose);
    final videoService = VideoService.forTesting(dio: videoDio);
    final channelService = ChannelService.forTesting(dio: channelDio);
    channelService.toggleSubscribe('ch1');
    await tester.runAsync(() async {
      videoService.updateSubscribedChannelIds({'ch1'});
      await videoService.refreshVideos();
    });

    await tester.binding.setSurfaceSize(const Size(390, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: VideoFeedScreen(
            authService: auth,
            notificationsFeedService: notificationFeed,
            videoService: videoService,
            channelService: channelService,
          ),
        ),
      ),
    );
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(videoService.videos.length, 14);
    expect(find.text('Video 0'), findsOneWidget);
    expect(notificationFeed.unseenCount, 0);
    final refresh = tester.widget<RefreshIndicator>(find.byType(RefreshIndicator));
    var refreshCompleted = false;
    refresh.onRefresh().then((_) => refreshCompleted = true);
    for (var i = 0; i < 10 && !refreshCompleted; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(refreshCompleted, isTrue);
    expect(notificationFeed.unseenCount, 1);

    final listScrollable = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    );
    await tester.drag(listScrollable, const Offset(0, -350));
    await tester.pump(const Duration(milliseconds: 100));

    final scrolledBefore =
        tester.state<ScrollableState>(listScrollable).position.pixels;
    expect(scrolledBefore, greaterThan(0));

    // Unmount VideoFeedScreen (simulating ShellRoute swap to /watch/:id)
    await tester.pumpWidget(
      MaterialApp(theme: _testTheme(), home: const Scaffold(body: SizedBox())),
    );
    await tester.pump();

    // Remount VideoFeedScreen (simulating pop back to /feed)
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: VideoFeedScreen(
            authService: _StubAuth(),
            videoService: videoService,
            channelService: channelService,
          ),
        ),
      ),
    );
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    final restoredScrollable = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    );
    final scrolledAfter =
        tester.state<ScrollableState>(restoredScrollable).position.pixels;
    expect(scrolledAfter, closeTo(scrolledBefore, 1.0));
  });
}

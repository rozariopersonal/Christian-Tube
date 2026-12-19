import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/layout/shell_back_handler.dart';
import 'package:mobile/core/models/playlist.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:mobile/features/playlists/services/watch_later_service.dart';
import 'package:mobile/features/search/controllers/video_search_controller.dart';
import 'package:mobile/features/search/models/video_search_models.dart';
import 'package:mobile/features/search/search_screen.dart';
import 'package:mobile/features/search/services/video_search_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/features/sermon_moments/controllers/moment_search_controller.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/search/widgets/search_empty_states.dart';
import 'package:mobile/features/search/widgets/search_shimmer_loading.dart';
import 'package:mobile/shared/ui/search_video_card.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

Video _video(String id, {String? title}) => Video(
      id: id,
      title: title ?? 'Saved by Grace Through Faith — Exposition $id',
      thumbnailUrl: '',
      channelId: 'ch1',
      channelTitle: 'Desiring God',
      viewCount: 48000,
      publishedAt: DateTime(2025, 1, 1),
      duration: '34:18',
      type: 'VIDEO',
    );

Short _short(String id, {String? title}) => Short(
      id: id,
      title: title ?? 'What Grace Really Means $id',
      videoUrl: 'https://www.youtube.com/shorts/$id',
      thumbnailUrl: '',
      channelId: 'ch1',
      channelTitle: 'Desiring God',
      viewCount: 18000,
      publishedAt: DateTime(2025, 1, 1),
      duration: '0:52',
      durationSeconds: 52,
    );

class _FakeSearchService extends VideoSearchService {
  List<Video> videos;
  List<Short> shorts;
  bool throwOnSearch = false;
  final videoQueries = <String>[];
  final shortQueries = <String>[];

  _FakeSearchService({
    this.videos = const [],
    this.shorts = const [],
  });

  @override
  Future<List<Video>> searchVideos({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    cancelToken,
  }) async {
    if (throwOnSearch) throw Exception('network error');
    videoQueries.add(query);
    return offset == 0 ? videos : const [];
  }

  @override
  Future<List<Short>> searchShorts({
    required String query,
    required VideoSearchSort sort,
    int limit = 24,
    int offset = 0,
    cancelToken,
  }) async {
    if (throwOnSearch) throw Exception('network error');
    shortQueries.add(query);
    return offset == 0 ? shorts : const [];
  }
}

class _FakeWatchLaterService extends WatchLaterService {
  final Set<String> savedIds;
  int toggleCalls = 0;

  _FakeWatchLaterService({Set<String>? initial})
      : savedIds = initial ?? <String>{},
        super.forTesting();

  @override
  bool isWatchLater(String videoId) => savedIds.contains(videoId);

  @override
  Future<bool> toggleWatchLater(Video video) async {
    toggleCalls++;
    if (savedIds.contains(video.id)) {
      savedIds.remove(video.id);
      notifyListeners();
      return false;
    }
    savedIds.add(video.id);
    notifyListeners();
    return true;
  }
}

class _FakePlaylistService extends PlaylistService {
  final List<(String, List<Video>)> created = [];

  _FakePlaylistService() : super.forTesting();

  @override
  Future<Playlist> createPlaylistWithVideos(
    String name, {
    required List<Video> videos,
    String? description,
  }) async {
    created.add((name, List<Video>.from(videos)));
    return Playlist(
      id: 'pl_${created.length}',
      title: name,
      videos: videos,
      createdAt: DateTime(2025, 1, 1),
      updatedAt: DateTime(2025, 1, 1),
    );
  }
}

Widget _wrap(
  Widget child, {
  required double width,
  double textScale = 1.0,
  bool dark = true,
}) {
  return MediaQuery(
    data: MediaQueryData(
      size: Size(width, 900),
      textScaler: TextScaler.linear(textScale),
    ),
    child: MaterialApp(
      theme: dark
          ? ThemeData.dark().copyWith(extensions: const [AppTokens.dark])
          : ThemeData.light().copyWith(extensions: const [AppTokens.light]),
      home: child,
    ),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  tearDown(() {
    ShellBackHandler.resetInterceptors();
  });

  group('SearchScreen responsive & no-overflow contract (AGENTS.md)', () {
    for (final width in const [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'renders results and selection mode without overflow at ${width.toInt()}dp (2.0x text scale)',
        (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);

          tester.view.physicalSize = const Size(840, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);

          final service = _FakeSearchService(
            videos: [_video('v1'), _video('v2'), _video('v3')],
            shorts: [_short('s1'), _short('s2'), _short('s3'), _short('s4')],
          );
          final controller = VideoSearchController(service: service);
          addTearDown(controller.dispose);
          await controller.search('grace', filter: VideoSearchFilter.videos);

          await tester.pumpWidget(
            _wrap(
              SearchScreen(
                controller: controller,
                watchLaterService: _FakeWatchLaterService(),
                playlistService: _FakePlaylistService(),
                queueController: VideoQueueController(),
              ),
              width: width,
              textScale: 2.0,
              dark: width != 600.0, // exercises both dark and light themes
            ),
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          // No leading back button
          expect(find.byIcon(Icons.arrow_back), findsNothing);
          // Compact uses SearchVideoCard; medium/expanded use VideoGridCard
          if (width < 600) {
            expect(find.byType(SearchVideoCard), findsWidgets);
            expect(find.byType(VideoGridCard), findsNothing);
          } else {
            expect(find.byType(VideoGridCard), findsWidgets);
            expect(find.byType(SearchVideoCard), findsNothing);
          }

          // Enter selection mode & verify zero overflow with bottom bar
          controller.enterSelectionMode(initialVideoId: 'v1');
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(find.text('Play Now'), findsOneWidget);
          expect(find.text('Watch Later'), findsOneWidget);
          expect(find.text('Create Playlist'), findsOneWidget);
        },
      );
    }
  });

  group('SearchScreen moments mode', () {
    for (final width in const [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('toggle, search and results at ${width.toInt()}dp',
          (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final moments = MomentSearchController(
          searcher: (q) async => [
            const SermonMoment(
              chunkId: 'c1',
              videoId: 'v1',
              title: 'Forgiveness: Letting Go',
              channelName: 'Zac Poonen',
              quote: 'When you refuse to forgive someone...',
              startSeconds: 834,
              endSeconds: 870,
              score: 0.9,
            ),
          ],
        );
        addTearDown(moments.dispose);

        await tester.pumpWidget(
          _wrap(
            SearchScreen(
              controller: VideoSearchController(service: _FakeSearchService()),
              momentController: moments,
              watchLaterService: _FakeWatchLaterService(),
              playlistService: _FakePlaylistService(),
              queueController: VideoQueueController(),
            ),
            width: width,
            textScale: 2.0,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Moments'), findsOneWidget);
        expect(find.text('Search videos & shorts'), findsNothing);
        expect(find.byIcon(Icons.sort_rounded), findsNothing);

        await tester.ensureVisible(find.text('Moments'));
        await tester.tap(find.text('Moments'));
        await tester.pumpAndSettle();
        expect(find.byIcon(Icons.sort_rounded), findsNothing);
        expect(find.text('Search videos or moments'), findsOneWidget);
        expect(find.text('Try asking'), findsNothing);
        final field = find.byKey(const ValueKey('media-search-field'));
        final idleTop = tester.getTopLeft(field).dy;

        await tester.enterText(find.byType(TextField), 'forgiveness');
        await tester.testTextInput.receiveAction(TextInputAction.search);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(tester.getTopLeft(field).dy, idleTop);
        expect(find.textContaining('13:54'), findsOneWidget);
        expect(find.text('1 moment for “forgiveness”'),
            findsOneWidget);
      });
    }
  });

  group('SearchScreen workflows & actions', () {
    testWidgets('tapping a moment result pushes watch route with startAt',
        (tester) async {
      final service = _FakeSearchService();
      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);
      final moments = MomentSearchController(
        searcher: (q) async => [
          const SermonMoment(
            chunkId: 'c1',
            videoId: 'v1',
            title: 'Forgiveness: Letting Go',
            channelName: 'Zac Poonen',
            quote: 'When you refuse to forgive someone...',
            startSeconds: 834,
            endSeconds: 870,
            score: 0.9,
          ),
        ],
      );
      addTearDown(moments.dispose);
      Object? capturedExtra;
      late final GoRouter router;
      router = GoRouter(
        initialLocation: '/search',
        routes: [
          GoRoute(
            path: '/search',
            builder: (context, state) => SearchScreen(
              controller: controller,
              momentController: moments,
              watchLaterService: _FakeWatchLaterService(),
              playlistService: _FakePlaylistService(),
              queueController: VideoQueueController(),
            ),
          ),
          GoRoute(
            path: '/watch/:id',
            builder: (context, state) {
              capturedExtra = state.extra;
              return Scaffold(
                body: Text('Watch ${state.pathParameters['id']}'),
              );
            },
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        MaterialApp.router(
          theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
          routerConfig: router,
        ),
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('Moments'));
      await tester.tap(find.text('Moments'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'forgiveness');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();

      await tester.tap(find.text('Forgiveness: Letting Go'));
      await tester.pumpAndSettle();

      expect(find.text('Watch v1'), findsOneWidget);
      final extra = capturedExtra as Map<String, dynamic>?;
      expect(extra?['startAt'], 834);
      expect(extra?['momentContext'], isNotNull);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Moments toggle searches only on submit and preserves query',
        (tester) async {
      final service = _FakeSearchService(videos: [_video('v1')]);
      final controller = VideoSearchController(service: service);
      final queries = <String>[];
      final moments = MomentSearchController(searcher: (q) async {
        queries.add(q);
        return [];
      });
      addTearDown(controller.dispose);
      addTearDown(moments.dispose);
      await tester.pumpWidget(_wrap(SearchScreen(
        controller: controller, momentController: moments,
      ), width: 400));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'grace');
      await tester.tap(find.text('Moments'));
      await tester.pumpAndSettle();
      expect(service.videoQueries, isEmpty);
      expect(queries, isEmpty);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'grace');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(queries, ['grace']);
      expect(service.videoQueries, isEmpty);
      await tester.tap(find.text('Moments'));
      await tester.pumpAndSettle();
      expect(service.videoQueries, isEmpty);
      await tester.tap(find.byKey(const ValueKey('inline-search-submit')));
      await tester.pumpAndSettle();
      expect(service.videoQueries, ['grace']);
      expect(service.shortQueries, isEmpty);
    });

    testWidgets('shorts share history and support fill, remove and clear',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'search_history_video': <String>['Grace', 'Faith'],
      });
      final service = _FakeSearchService();
      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);
      await tester.pumpWidget(_wrap(SearchScreen(
        entry: SearchEntry.shorts, controller: controller,
      ), width: 400));
      await tester.pumpAndSettle();
      expect(find.text('Search Shorts'), findsOneWidget);
      expect(find.byType(FilterChip), findsNothing);
      await tester.tap(find.byTooltip('Fill search').first);
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'Grace');
      expect(find.byTooltip('Remove from history'), findsNothing);
      expect(find.text('Clear all'), findsNothing);
      await tester.tap(find.byKey(const ValueKey('inline-search-submit')));
      await tester.pumpAndSettle();
      expect(service.shortQueries, ['Grace']);
      expect(service.videoQueries, isEmpty);
      await tester.tap(find.byIcon(Icons.close_rounded));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Remove from history').first);
      await tester.pumpAndSettle();
      expect(find.text('Grace'), findsNothing);
      await tester.tap(find.text('Clear all'));
      await tester.pumpAndSettle();
      expect(find.text('Your recent searches will appear here.'), findsOneWidget);
    });

    testWidgets('real recent query stays below the pill and can be rerun',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'search_history_video': <String>['Sermons'],
      });

      final service = _FakeSearchService(videos: [_video('v1')]);
      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        _wrap(
          SearchScreen(
            controller: controller,
            momentController: MomentSearchController(searcher: (_) async => []),
            watchLaterService: _FakeWatchLaterService(),
            playlistService: _FakePlaylistService(),
            queueController: VideoQueueController(),
          ),
          width: 400,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Search videos & shorts'), findsNothing);
      expect(find.text('Recent searches'), findsOneWidget);
      expect(find.text('Worship'), findsNothing);
      final searchField = find.byKey(const ValueKey('media-search-field'));
      final idleTop = tester.getTopLeft(searchField).dy;
      expect(idleTop, lessThan(100));
      expect(tester.widget<TextField>(find.byType(TextField)).focusNode!.hasFocus,
          isTrue);
      await tester.ensureVisible(find.text('Sermons'));
      await tester.tap(find.text('Sermons'));
      await tester.pumpAndSettle();

      expect(controller.state.submittedQuery, 'Sermons');
      expect(tester.getTopLeft(searchField).dy, idleTop);
      expect(find.byType(SearchVideoCard), findsOneWidget);
    });

    testWidgets('Play all populates VideoQueueController', (tester) async {
      final service = _FakeSearchService(videos: [_video('v1'), _video('v2')]);
      final controller = VideoSearchController(service: service);
      final queue = VideoQueueController();
      addTearDown(controller.dispose);
      addTearDown(queue.dispose);

      await controller.search('grace', filter: VideoSearchFilter.videos);

      await tester.pumpWidget(
        _wrap(
          SearchScreen(
            controller: controller,
            watchLaterService: _FakeWatchLaterService(),
            playlistService: _FakePlaylistService(),
            queueController: queue,
          ),
          width: 400,
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Play all'));
      await tester.pumpAndSettle();

      expect(queue.state.queue.map((v) => v.id), ['v1', 'v2']);
      expect(queue.state.currentIndex, 0);
    });

    testWidgets(
      'Multi-select Watch Later is idempotent and Create Playlist pre-fills query',
      (tester) async {
        tester.view.physicalSize = const Size(840, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final service = _FakeSearchService(
          videos: [_video('v1'), _video('v2')],
        );
        final controller = VideoSearchController(service: service);
        final watchLater = _FakeWatchLaterService(initial: {'v1'});
        final playlists = _FakePlaylistService();
        final queue = VideoQueueController();
        addTearDown(controller.dispose);
        addTearDown(watchLater.dispose);
        addTearDown(playlists.dispose);
        addTearDown(queue.dispose);

        await controller.search('grace', filter: VideoSearchFilter.videos);

        await tester.pumpWidget(
          _wrap(
            SearchScreen(
              controller: controller,
              watchLaterService: watchLater,
              playlistService: playlists,
              queueController: queue,
            ),
            width: 840,
          ),
        );
        await tester.pumpAndSettle();

        // Enter selection mode & select all
        await tester.tap(find.text('Select'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Select all'));
        await tester.pumpAndSettle();

        // Bulk Watch Later skips already-saved v1, saves only v2
        await tester.tap(find.text('Watch Later'));
        await tester.pumpAndSettle();
        expect(watchLater.savedIds, {'v1', 'v2'});
        expect(watchLater.toggleCalls, 1);
        expect(find.text('Saved 1 video to Watch Later'), findsOneWidget);

        // Create Playlist pre-fills "Grace" and creates with selected videos
        await tester.tap(find.text('Select'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Select all'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Create Playlist'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Create Playlist'));
        await tester.pumpAndSettle();

        expect(find.text('Create'), findsOneWidget);
        await tester.tap(find.text('Create'));
        await tester.pumpAndSettle();

        expect(playlists.created.length, 1);
        expect(playlists.created.first.$1, 'Grace');
        expect(playlists.created.first.$2.map((v) => v.id), ['v1', 'v2']);
      },
    );

    testWidgets('empty state shows Try All on Videos tab and Clear search',
        (tester) async {
      final service = _FakeSearchService(videos: const [], shorts: const []);
      final controller = VideoSearchController(service: service);
      addTearDown(controller.dispose);
      await controller.selectFilter(VideoSearchFilter.videos);
      await controller.search('xyz');

      await tester.pumpWidget(
        _wrap(
          SearchScreen(
            controller: controller,
            watchLaterService: _FakeWatchLaterService(),
            playlistService: _FakePlaylistService(),
            queueController: VideoQueueController(),
          ),
          width: 400,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('No results for "xyz"'), findsOneWidget);
      expect(find.text('Try All'), findsNothing);
      expect(find.text('Clear search'), findsOneWidget);

      await tester.tap(find.text('Clear search'));
      await tester.pumpAndSettle();
      expect(controller.state.hasSearched, isFalse);
    });

    testWidgets(
      'shimmer loading, error state retry, shorts grid, and compact playlist sheet',
      (tester) async {
        tester.view.physicalSize = const Size(400, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        // 1. Shimmer loading across compact & expanded for all filters
        for (final filter in VideoSearchFilter.values) {
          await tester.pumpWidget(
            _wrap(SearchShimmerLoading(filter: filter), width: 400),
          );
          await tester.pump();
          expect(tester.takeException(), isNull);
        }
        await tester.pumpWidget(
          _wrap(
            const SearchShimmerLoading(filter: VideoSearchFilter.all),
            width: 1000,
          ),
        );
        await tester.pump();
        expect(tester.takeException(), isNull);

        // 2. Error state & Retry chip
        var retried = false;
        await tester.pumpWidget(
          _wrap(
            SearchErrorState(
              message: 'Could not complete search.',
              onRetry: () => retried = true,
            ),
            width: 400,
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Retry'));
        expect(retried, isTrue);

        // 3. Sort menu, Shorts See all -> Shorts grid, and compact Create Playlist sheet + Play Now bulk
        final service = _FakeSearchService(
          videos: [_video('v1'), _video('v2')],
          shorts: [_short('s1'), _short('s2'), _short('s3'), _short('s4')],
        );
        final controller = VideoSearchController(service: service);
        final playlists = _FakePlaylistService();
        final queue = VideoQueueController();
        addTearDown(controller.dispose);
        addTearDown(playlists.dispose);
        addTearDown(queue.dispose);

        await controller.search('grace', filter: VideoSearchFilter.videos);

        await tester.pumpWidget(
          _wrap(
            SearchScreen(
              controller: controller,
              watchLaterService: _FakeWatchLaterService(),
              playlistService: playlists,
              queueController: queue,
            ),
            width: 400,
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byTooltip('Sort video and short results'), findsNothing);
        expect(controller.state.sort, VideoSearchSort.relevance);

        await tester.tap(find.text('Select'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Select all'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Create Playlist'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Create Playlist'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Create'));
        await tester.pumpAndSettle();
        expect(playlists.created.length, 1);

        // Bulk Play Now queues selected videos
        await tester.tap(find.text('Select'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Select all'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Play Now'));
        await tester.pumpAndSettle();
        expect(queue.state.queue.map((v) => v.id), ['v1', 'v2']);
      },
    );

    testWidgets(
      'initialFilter preselects Shorts filter and updates hint text',
      (tester) async {
        final queue = VideoQueueController();
        addTearDown(queue.dispose);
        await tester.pumpWidget(
          _wrap(
            SearchScreen(
              entry: SearchEntry.shorts,
              watchLaterService: _FakeWatchLaterService(),
              playlistService: _FakePlaylistService(),
              queueController: queue,
            ),
            width: 400,
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Search shorts'), findsOneWidget);
        expect(find.text('Search Shorts'), findsOneWidget);
      },
    );
  });
}


import 'dart:io';
import 'package:mobile/features/sermon_moments/controllers/moment_search_controller.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/screens/bible_search_screen.dart';
import 'package:mobile/features/search/search_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:dio/dio.dart';
import 'package:mobile/features/bible/controllers/bible_search_controller.dart';
import 'package:mobile/features/bible/models/bible_search_hit.dart';
import 'package:mobile/features/bible/services/bible_search_service.dart';
import 'package:mobile/core/layout/shell_back_handler.dart';
import 'package:mobile/core/models/playlist.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:mobile/features/playlists/services/watch_later_service.dart';
import 'package:mobile/features/search/controllers/video_search_controller.dart';
import 'package:mobile/features/search/models/video_search_models.dart';
import 'package:mobile/features/search/services/video_search_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';

class _FakeBibleSearchService extends BibleSearchService {
  final List<BibleSearchHit> stubHits;
  int searchCalls = 0;
  String? lastQuery;
  String? lastLocalizedVersion;

  _FakeBibleSearchService(this.stubHits) : super(dio: Dio());

  @override
  Future<List<BibleSearchHit>> search(
    String query, {
    String? versionId,
    int limit = 30,
  }) async {
    searchCalls++;
    lastQuery = query;
    return stubHits;
  }

  @override
  Future<List<BibleSearchHit>> localizeHits(
    List<BibleSearchHit> hits, {
    required String versionId,
  }) async {
    lastLocalizedVersion = versionId;
    return hits
        .map((h) => h)
        .toList();
  }
}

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

void main() {
  const capture = ValueKey('search-polish-preview-surface');

  setUpAll(() async {
    // Flutter's headless test default is the blocky Ahem font. Use the hosted
    // Ubuntu font for readable widget previews; this is not an Android shot.
    final bytes = await File('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
        .readAsBytes();
    final loader = FontLoader('Preview Sans')
      ..addFont(Future.value(ByteData.sublistView(bytes)));
    await loader.load();
    final flutterRoot = Platform.environment['FLUTTER_ROOT']!;
    final iconBytes = await File(
      '$flutterRoot/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    ).readAsBytes();
    final icons = FontLoader('MaterialIcons')
      ..addFont(Future.value(ByteData.sublistView(iconBytes)));
    await icons.load();
  });

  Future<void> mount(WidgetTester tester, Widget screen) async {
    tester.view.physicalSize = const Size(400, 820);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      RepaintBoundary(
        key: capture,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
            extensions: const [AppTokens.light],
            fontFamily: 'Preview Sans',
          ),
          home: screen,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }


  testWidgets('Bible submitted results render below a docked field', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final service = _FakeBibleSearchService(const [
      BibleSearchHit(id: '49:2:8-9', score: .96, kind: 'passage',
        bookNumber: 49, bookName: 'Ephesians', chapter: 2, verse: 8,
        endVerse: 9, reference: 'Ephesians 2:8-9',
        text: 'For by grace are ye saved through faith; and that not of yourselves: it is the gift of God: Not of works, lest any man should boast.'),
      BibleSearchHit(id: '45:5:1', score: .9, kind: 'verse',
        bookNumber: 45, bookName: 'Romans', chapter: 5, verse: 1,
        reference: 'Romans 5:1',
        text: 'Therefore being justified by faith, we have peace with God through our Lord Jesus Christ:'),
      BibleSearchHit(id: '58:11:1', score: .85, kind: 'verse',
        bookNumber: 58, bookName: 'Hebrews', chapter: 11, verse: 1,
        reference: 'Hebrews 11:1',
        text: 'Now faith is the substance of things hoped for, the evidence of things not seen.'),
    ]);
    final controller = BibleSearchController(service: service, versionId: 'KJV', currentBook: 'Genesis');
    addTearDown(controller.dispose);
    await mount(tester, BibleSearchScreen(controller: controller));
    final field = find.byKey(const ValueKey('bible-search-field'));
    final idle = tester.getTopLeft(field).dy;
    await tester.enterText(find.byType(TextField), 'faith');
    await tester.tap(find.byTooltip('Search'));
    await tester.pumpAndSettle();
    expect(service.lastQuery, 'faith');
    expect(tester.getTopLeft(field).dy, lessThan(idle));
    expect(find.textContaining('Ephesians 2:8'), findsWidgets);
    expect(tester.takeException(), isNull);
    await expectLater(find.byKey(capture), matchesGoldenFile('goldens/mobile-search-polish/bible-search-results.png'));
  });

  testWidgets('Media submitted results render below a docked field', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = VideoSearchController(service: _FakeSearchService(
      videos: [
        _video('v1', title: 'Saved by Grace Through Faith'),
        _video('v2', title: 'What It Means to Walk by Faith'),
        _video('v3', title: 'Faith in the Middle of a Trial'),
      ],
      shorts: [_short('s1', title: 'Faith in Everyday Life')],
    ));
    addTearDown(controller.dispose);
    addTearDown(ShellBackHandler.resetInterceptors);
    final moments = MomentSearchController(searcher: (_) async => const [
      SermonMoment(chunkId: 'fixture1', videoId: 'preview1',
        title: 'Forgiveness: Letting Go', channelName: 'Sample sermon channel',
        quote: 'When you refuse to forgive someone, the bitterness can stay with you. Forgiveness lets you begin again.',
        startSeconds: 834, endSeconds: 870, score: .90),
      SermonMoment(chunkId: 'fixture2', videoId: 'preview2',
        title: 'Learning to Forgive', channelName: 'Sample sermon channel',
        quote: 'Think of the grace we have received before we respond to those who have hurt us.',
        startSeconds: 105, endSeconds: 135, score: .85),
    ]);
    addTearDown(moments.dispose);
    await mount(tester, SearchScreen(controller: controller, momentController: moments,
      watchLaterService: _FakeWatchLaterService(),
      playlistService: _FakePlaylistService(),
      queueController: VideoQueueController(),
    ));
    final field = find.byKey(const ValueKey('media-search-field'));
    final idle = tester.getTopLeft(field).dy;
    await tester.ensureVisible(find.text('Moments'));
    await tester.tap(find.text('Moments'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'forgiveness');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(field).dy, lessThan(idle));
    expect(find.textContaining('Play from 13:54'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await expectLater(find.byKey(capture), matchesGoldenFile('goldens/mobile-search-polish/media-search-results.png'));
  });
}

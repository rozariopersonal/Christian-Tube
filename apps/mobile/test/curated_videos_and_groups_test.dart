import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/link/deep_link_service.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/models/video_group.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/services/audio_subscription_filter.dart';
import 'package:mobile/features/audio/widgets/audio_search_delegate.dart';
import 'package:mobile/features/audio/widgets/audio_series_header.dart';
import 'package:mobile/features/audio/widgets/audio_series_list_tile.dart';
import 'package:mobile/features/channels/channels_screen.dart';
import 'package:mobile/features/channels/widgets/request_channel_sheet.dart';
import 'package:mobile/features/curated/controllers/curated_videos_controller.dart';
import 'package:mobile/features/curated/screens/curated_video_detail_page.dart';
import 'package:mobile/features/curated/screens/curated_videos_page.dart';
import 'package:mobile/features/curated/screens/group_editor_page.dart';
import 'package:mobile/features/curated/screens/submit_video_page.dart';
import 'package:mobile/features/curated/services/curated_videos_service.dart';
import 'package:mobile/features/curated/services/video_groups_service.dart';
import 'package:mobile/features/feed/video_service.dart';
import 'package:mobile/shared/ui/content_filter_bar.dart';
import 'package:mobile/shared/ui/content_filter_sheet.dart';
import 'package:mobile/shared/ui/group_avatar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeVideoGroupsService extends VideoGroupsService {
  _FakeVideoGroupsService() : super.forTesting();

  @override
  Future<List<VideoGroup>> fetchPublicGroups({bool forceRefresh = false}) async =>
      const [
        VideoGroup(
          id: 'grp-1',
          name: 'Testimony',
          iconName: 'church',
          iconColor: 'accent',
          videoCount: 2,
          shortCount: 1,
          songCount: 0,
          totalCount: 3,
        ),
      ];

  @override
  Future<List<VideoGroup>> fetchAdminGroups() async => fetchPublicGroups();

  @override
  Future<VideoGroup> createGroup({
    required String name,
    String? description,
    String? iconName,
    String? iconColor,
    String? coverUrl,
    int? sortOrder,
  }) async =>
      VideoGroup(id: 'grp-new', name: name);

  @override
  Future<VideoGroup> updateGroup(
    String id, {
    String? name,
    String? description,
    String? iconName,
    String? iconColor,
    String? coverUrl,
    bool? isActive,
    int? sortOrder,
  }) async =>
      VideoGroup(id: id, name: name ?? 'Updated');

  @override
  Future<void> deleteGroup(String id) async {}
}

class _FakeCuratedVideosService extends CuratedVideosService {
  @override
  Future<List<Video>> fetchCuratedVideos({
    String? groupId,
    bool ungrouped = false,
    String? mediaKind,
    String? query,
    int limit = 50,
    int offset = 0,
  }) async =>
      [
        Video(
          id: 'dQw4w9WgXcQ',
          title: 'Curated Sermon Clip',
          thumbnailUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
          channelId: '',
          channelTitle: 'Guest Channel',
          publishedAt: DateTime(2026, 1, 1),
          mediaKind: 'VIDEO',
          groupId: 'grp-1',
          groupName: 'Testimony',
        ),
      ];

  @override
  Future<List<YoutubeSearchResult>> searchYoutube(
    String query, {
    int limit = 15,
  }) async =>
      const [
        YoutubeSearchResult(
          id: 'abc12345678',
          title: 'Search Result Video',
          channelName: 'Speaker Channel',
          thumbnail: 'https://img.youtube.com/vi/abc12345678/hqdefault.jpg',
        ),
      ];

  @override
  Future<Video> addCuratedVideo({
    required String urlOrId,
    required String mediaKind,
    String? groupId,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
    String? titleOverride,
  }) async =>
      Video(
        id: 'abc12345678',
        title: titleOverride ?? 'Added Video',
        thumbnailUrl: 'https://img.youtube.com/vi/abc12345678/hqdefault.jpg',
        channelId: '',
        channelTitle: 'Speaker Channel',
        publishedAt: DateTime(2026, 1, 1),
        mediaKind: mediaKind,
        groupId: groupId,
      );

  @override
  Future<VideoRequestItem> submitVideoRequest({
    required String youtubeUrl,
    required String mediaKind,
    String? youtubeVideoId,
    String? title,
    String? thumbnail,
    String? channelName,
    String? duration,
    String? groupId,
    String? suggestedGroupName,
    String? requestedGroupIcon,
    String? note,
  }) async =>
      VideoRequestItem(
        id: 'req-1',
        youtubeUrl: youtubeUrl,
        mediaKind: mediaKind,
        groupId: groupId,
        suggestedGroupName: suggestedGroupName,
        status: 'PENDING',
        createdAt: DateTime(2026, 1, 1),
      );
}

class _FakeAuthService extends AuthService {
  final bool _admin;
  _FakeAuthService({required bool isAdmin}) : _admin = isAdmin;

  @override
  bool get isAdmin => _admin;
}

Widget _wrapAtWidth(double width, Widget child) {
  return MaterialApp(
    theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
    home: MediaQuery(
      data: MediaQueryData(size: Size(width, 900)),
      child: child,
    ),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Model serialization & curated helpers', () {
    test('Video parses standalone curated and group fields', () {
      final v = Video.fromJson({
        'id': 'xyz12345678',
        'title': 'Standalone Talk',
        'channelId': null,
        'channelName': 'Independent Channel',
        'groupId': 'grp-1',
        'groupName': 'Testimony',
        'groupIconName': 'church',
        'groupIconColor': 'accent',
        'mediaKind': 'VIDEO',
      });
      expect(v.isStandaloneCurated, isTrue);
      expect(v.channelTitle, 'Independent Channel');
      expect(v.groupId, 'grp-1');
      expect(v.groupName, 'Testimony');
      expect(v.mediaKind, 'VIDEO');
      expect(v.toJson()['groupId'], 'grp-1');
    });

    test('Short preserves group fields through fromJson and toJson', () {
      final s = Short.fromJson({
        'id': 'short123456',
        'title': 'Quick Encouragement',
        'channelId': null,
        'channelName': 'Creator',
        'groupId': 'grp-2',
        'groupName': 'Clips',
        'mediaKind': 'SHORT',
      });
      expect(s.groupId, 'grp-2');
      expect(s.groupName, 'Clips');
      expect(s.toJson()['groupName'], 'Clips');
    });

    test('AudioSeries removes hardcoded Zac Poonen fallback and marks curated series', () {
      final s = AudioSeries.fromJson({
        'id': 'grp-yt-curated',
        'title': 'Curated Videos',
        'category': 'YouTube',
        'language': '',
        'groupId': 'grp-1',
        'groupName': 'Testimony',
      });
      expect(s.speaker, 'Testimony');
      expect(s.language, '');
      expect(s.isCuratedSeries, isTrue);

      final sNoGroup = AudioSeries.fromJson({
        'id': 'ser-1',
        'title': 'Archive Talk',
        'category': 'Sermons',
      });
      expect(sNoGroup.speaker, '');
      expect(
        isSubscribedAudioSeries(
          subscribedChannelIds: const {},
          subscribedChannelNames: const {},
          series: s,
        ),
        isTrue,
      );
    });
  });

  group('CuratedVideosController', () {
    test('loads groups, searches youtube, and adds curated video', () async {
      final controller = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await controller.loadInitial();
      expect(controller.state.groups.length, 1);
      expect(controller.state.videos.length, 1);

      await controller.searchYoutube('testimony');
      expect(controller.state.youtubeResults.length, 1);

      final added = await controller.addCuratedVideo(
        urlOrId: 'abc12345678',
        mediaKind: 'VIDEO',
        groupId: 'grp-1',
      );
      expect(added?.id, 'abc12345678');
    });
  });

  group('Responsive widget tests at 320, 600, 840, 1400 px', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('SubmitVideoPage renders without overflow at $width px',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);

        final ctrl = CuratedVideosController(
          curatedService: _FakeCuratedVideosService(),
          groupsService: _FakeVideoGroupsService(),
        );
        await tester.pumpWidget(
          _wrapAtWidth(width, SubmitVideoPage(controller: ctrl)),
        );
        await tester.pumpAndSettle();
        expect(find.text('Submit Video'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('CuratedVideosPage renders without overflow at $width px',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);

        final ctrl = CuratedVideosController(
          curatedService: _FakeCuratedVideosService(),
          groupsService: _FakeVideoGroupsService(),
        );
        await tester.pumpWidget(
          _wrapAtWidth(
            width,
            CuratedVideosPage(
              controller: ctrl,
              authService: _FakeAuthService(isAdmin: true),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Curated Videos'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('GroupEditorPage renders without overflow at $width px',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);

        await tester.pumpWidget(
          _wrapAtWidth(
            width,
            GroupEditorPage(
              groupsService: _FakeVideoGroupsService(),
              authService: _FakeAuthService(isAdmin: true),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Video Groups'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('GroupAvatar renders icon from kGroupIcons', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          400,
          const Scaffold(
            body: GroupAvatar(
              iconName: 'church',
              iconColor: 'accent',
              label: 'Fellowship',
            ),
          ),
        ),
      );
      expect(find.byIcon(Icons.church_rounded), findsOneWidget);
    });

    test('VideoGroup, YoutubeSearchResult, and VideoRequestItem serialization', () {
      final group = VideoGroup.fromJson({
        'id': 'g1',
        'name': 'Apologetics',
        'description': 'Defense of faith',
        'iconName': 'shield',
        'iconColor': 'blue',
        'coverUrl': 'https://img/cover.jpg',
        'isActive': true,
        'sortOrder': 2,
        'videoCount': 4,
        'shortCount': 1,
        'songCount': 0,
        '_count': {'videos': 5},
      });
      expect(group.totalCount, 5);
      final json = group.toJson();
      expect(json['name'], 'Apologetics');
      expect(json['coverUrl'], 'https://img/cover.jpg');

      final yt = YoutubeSearchResult.fromJson({
        'videoId': 'abc12345678',
        'title': 'Short Clip',
        'channelTitle': 'Test Ch',
        'isShort': true,
      });
      expect(yt.id, 'abc12345678');
      expect(yt.mediaKindHint, 'SHORT');
      expect(yt.thumbnail, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg');

      final req = VideoRequestItem.fromJson({
        'id': 'req1',
        'youtubeUrl': 'https://youtu.be/abc12345678',
        'videoId': 'abc12345678',
        'title': 'Requested',
        'mediaKind': 'SONG',
        'status': 'PENDING',
        'requestedBy': {'name': 'Alice', 'email': 'alice@example.com'},
        'createdAt': '2026-02-01T12:00:00Z',
      });
      expect(req.requesterName, 'Alice');
      expect(req.requesterEmail, 'alice@example.com');
      expect(req.mediaKind, 'SONG');
    });

    test('CuratedVideosService executes all endpoints via Dio', () async {
      final calls = <String>[];
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.httpClientAdapter = _MockAdapter((options) {
        calls.add('${options.method} ${options.path}');
        if (options.path == '/api/videos/search-youtube') {
          return _MockAdapter.json([
            {'id': 'v1234567890', 'title': 'Search Hit', 'isShort': false},
          ]);
        }
        if (options.path == '/api/videos/curated' && options.method == 'GET') {
          return _MockAdapter.json({
            'videos': [
              {
                'id': 'v1234567890',
                'title': 'Curated Hit',
                'thumbnailUrl': '',
                'channelId': '',
                'channelTitle': 'YouTube',
                'publishedAt': '2026-01-01T00:00:00Z',
              },
            ],
          });
        }
        if (options.path == '/api/videos/curated' && options.method == 'POST') {
          return _MockAdapter.json({
            'id': 'v1234567890',
            'title': 'Created',
            'thumbnailUrl': '',
            'channelId': '',
            'channelTitle': 'YouTube',
            'publishedAt': '2026-01-01T00:00:00Z',
          });
        }
        if (options.path == '/api/videos/curated/v1234567890' &&
            options.method == 'PATCH') {
          return _MockAdapter.json({
            'id': 'v1234567890',
            'title': 'Updated',
            'thumbnailUrl': '',
            'channelId': '',
            'channelTitle': 'YouTube',
            'publishedAt': '2026-01-01T00:00:00Z',
          });
        }
        if (options.path == '/api/videos/request') {
          return _MockAdapter.json({
            'id': 'r1',
            'youtubeUrl': 'https://youtu.be/v1234567890',
            'status': 'PENDING',
            'createdAt': '2026-01-01T00:00:00Z',
          });
        }
        if (options.path == '/api/videos/requests') {
          return _MockAdapter.json([
            {
              'id': 'r1',
              'youtubeUrl': 'https://youtu.be/v1234567890',
              'status': 'PENDING',
              'createdAt': '2026-01-01T00:00:00Z',
            },
          ]);
        }
        if (options.path == '/api/videos/v1234567890') {
          return _MockAdapter.json({
            'id': 'v1234567890',
            'title': 'Fetched',
            'thumbnailUrl': '',
            'channelId': '',
            'channelTitle': 'YouTube',
            'publishedAt': '2026-01-01T00:00:00Z',
          });
        }
        return _MockAdapter.json({'ok': true});
      });

      final svc = CuratedVideosService(dio: dio);
      expect(await svc.searchYoutube('  '), isEmpty);
      expect((await svc.searchYoutube('grace')).first.id, 'v1234567890');
      expect(
        (await svc.fetchCuratedVideos(
          groupId: 'g1',
          mediaKind: 'VIDEO',
          query: 'grace',
        ))
            .length,
        1,
      );
      final added = await svc.addCuratedVideo(
        urlOrId: 'v1234567890',
        mediaKind: 'SONG',
        groupId: 'g1',
        titleOverride: 'Custom',
      );
      expect(added.title, 'Created');
      final updated = await svc.updateCuratedVideo(
        'v1234567890',
        mediaKind: 'VIDEO',
        clearGroup: true,
        titleOverride: 'Renamed',
      );
      expect(updated.title, 'Updated');
      await svc.deleteCuratedVideo('v1234567890');
      final req = await svc.submitVideoRequest(
        youtubeUrl: 'https://youtu.be/v1234567890',
        mediaKind: 'VIDEO',
        groupId: 'g1',
        suggestedGroupName: 'New',
        note: 'Good',
      );
      expect(req.id, 'r1');
      expect((await svc.fetchVideoRequests()).length, 1);
      await svc.approveVideoRequest('r1', groupId: 'g1', mediaKind: 'VIDEO');
      await svc.rejectVideoRequest('r1', reason: 'Duplicate');
      expect((await svc.fetchVideoById('v1234567890'))?.id, 'v1234567890');
      expect(calls, contains('DELETE /api/videos/curated/v1234567890'));
    });

    test('VideoGroupsService caches public groups and mutates admin groups', () async {
      SharedPreferences.setMockInitialValues({});
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.httpClientAdapter = _MockAdapter((options) {
        if (options.path == '/api/video-groups' && options.method == 'GET') {
          return _MockAdapter.json([
            {'id': 'g1', 'name': 'Youth', 'iconName': 'group', 'iconColor': 'green'},
          ]);
        }
        if (options.path == '/api/video-groups/admin/all') {
          return _MockAdapter.json({
            'groups': [
              {'id': 'g1', 'name': 'Youth', 'isActive': false},
            ],
          });
        }
        return _MockAdapter.json({'id': 'g2', 'name': 'Worship'});
      });

      final svc = VideoGroupsService.forTesting(dio: dio);
      final pub = await svc.fetchPublicGroups();
      expect(pub.single.name, 'Youth');
      expect(svc.groups.single.id, 'g1');
      // Cached within 2 minutes
      expect((await svc.fetchPublicGroups()).single.id, 'g1');
      expect((await svc.fetchAdminGroups()).single.isActive, isFalse);

      final created = await svc.createGroup(
        name: 'Worship',
        description: 'Songs',
        iconName: 'music_note',
        iconColor: 'accent',
        coverUrl: 'https://img/c.jpg',
        sortOrder: 1,
      );
      expect(created.id, 'g2');
      final updated = await svc.updateGroup(
        'g2',
        name: 'Worship Updated',
        description: 'All songs',
        iconName: 'music_note',
        iconColor: 'accent',
        coverUrl: 'https://img/c2.jpg',
        isActive: true,
        sortOrder: 2,
      );
      expect(updated.id, 'g2');
      await svc.deleteGroup('g2');
    });

    test('CuratedVideosController search, add, submit, filter, and error handling', () async {
      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await ctrl.searchYoutube('   ');
      expect(ctrl.state.youtubeResults, isEmpty);
      await ctrl.searchYoutube('sermon');
      expect(ctrl.state.youtubeResults, hasLength(1));
      ctrl.clearYoutubeResults();
      expect(ctrl.state.youtubeResults, isEmpty);

      await ctrl.setFilters(groupId: 'grp-1', mediaKind: 'VIDEO', query: 'clip');
      expect(ctrl.state.selectedGroupId, 'grp-1');
      expect(ctrl.state.videos, hasLength(1));

      final added = await ctrl.addCuratedVideo(
        urlOrId: 'dQw4w9WgXcQ',
        mediaKind: 'VIDEO',
      );
      expect(added, isNotNull);
      final ok = await ctrl.submitVideoRequest(
        youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
        mediaKind: 'SONG',
      );
      expect(ok, isTrue);
      ctrl.dispose();
    });

    testWidgets('CuratedVideosPage locks non-admin and lets admin search/add', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          420,
          CuratedVideosPage(
            authService: _FakeAuthService(isAdmin: false),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);

      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          840,
          CuratedVideosPage(
            key: const Key('admin-curated'),
            initialKind: 'SONG',
            controller: ctrl,
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'https://youtu.be/dQw4w9WgXcQ');
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Song'));
      await tester.tap(find.text('Song'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Added'), findsOneWidget);
    });

    testWidgets('SubmitVideoPage searches YouTube and submits request', (tester) async {
      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          SubmitVideoPage(
            initialKind: 'VIDEO',
            controller: ctrl,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byType(TextField).first,
        'https://youtu.be/dQw4w9WgXcQ',
      );
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Submit Short'));
      await tester.tap(find.text('Submit Short'));
      await tester.pumpAndSettle();
      expect(find.text('Submission Received'), findsOneWidget);
    });

    testWidgets('GroupEditorPage creates, edits, and deletes groups', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            groupsService: _FakeVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'New Bible Group');
      await tester.pump();
      await tester.tap(find.byType(FilledButton).first);
      await tester.pumpAndSettle();

      // Open delete dialog for grp-1
      await tester.tap(find.byIcon(Icons.delete_outline).first);
      await tester.pumpAndSettle();
      expect(find.textContaining('Delete "Testimony"'), findsOneWidget);
      await tester.tap(find.text('Delete'));
      await tester.pumpAndSettle();
    });

    testWidgets('ContentFilterBar and ContentFilterSheet render FilterGroupOption chips', (tester) async {
      String? toggledGroup;
      const groups = [
        FilterGroupOption(
          id: 'g1',
          name: 'Testimony',
          iconName: 'church',
          iconColor: 'accent',
        ),
      ];
      expect(
        groups.first ==
            const FilterGroupOption(
              id: 'g1',
              name: 'Testimony',
              iconName: 'church',
              iconColor: 'accent',
            ),
        isTrue,
      );
      expect(groups.first.hashCode, isNonZero);

      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          Scaffold(
            body: Column(
              children: [
                ContentFilterBar(
                  activeFilterCount: 1,
                  onOpenFilters: () {},
                  showAllChip: true,
                  isAllSelected: false,
                  onSelectAll: () {},
                  groups: groups,
                  selectedGroupIds: const {'g1'},
                  onToggleGroup: (id) => toggledGroup = id,
                  frequentChannels: const [],
                  selectedChannelIds: const {},
                  onToggleChannel: (_) {},
                ),
                Expanded(
                  child: ContentFilterSheet(
                    itemNoun: 'videos',
                    statusOptions: FilterStatusOption.videoAndShortDefaults,
                    initialStatus: 'all',
                    groups: groups,
                    initialGroupIds: const {'g1'},
                    channels: const [],
                    initialChannelIds: const {},
                    categories: const ['All', 'Curated'],
                    initialCategory: 'All',
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Testimony').first);
      expect(toggledGroup, 'g1');
      expect(
        groups.first ==
            const FilterGroupOption(
              id: 'g2',
              name: 'Other',
              iconName: 'folder',
              iconColor: 'green',
            ),
        isFalse,
      );
    });

    test('CuratedVideosController error branches and updateGroupId', () async {
      final failingCurated = _FailingCuratedVideosService();
      final ctrl = CuratedVideosController(
        curatedService: failingCurated,
        groupsService: _FakeVideoGroupsService(),
      );
      await ctrl.loadInitial(includeAdminGroups: true);
      expect(ctrl.state.errorMessage, isNotNull);

      await ctrl.refreshVideos();
      expect(ctrl.state.errorMessage, isNotNull);

      await ctrl.searchYoutube('faith');
      expect(ctrl.state.errorMessage, isNotNull);

      expect(
        await ctrl.addCuratedVideo(urlOrId: 'dQw4w9WgXcQ', mediaKind: 'VIDEO'),
        isNull,
      );
      expect(
        await ctrl.submitVideoRequest(
          youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
          mediaKind: 'VIDEO',
        ),
        isFalse,
      );
      ctrl.dispose();

      // Also cover updateCuratedVideo with non-empty groupId
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.httpClientAdapter = _MockAdapter(
        (_) => _MockAdapter.json({
          'id': 'v1234567890',
          'title': 'With Group',
          'thumbnailUrl': '',
          'channelId': '',
          'channelTitle': 'YouTube',
          'publishedAt': '2026-01-01T00:00:00Z',
        }),
      );
      final svc = CuratedVideosService(dio: dio);
      final updated = await svc.updateCuratedVideo(
        'v1234567890',
        groupId: 'grp-1',
      );
      expect(updated.title, 'With Group');
    });

    testWidgets('CuratedVideosPage searches YouTube, filters groups, and quick-adds results', (tester) async {
      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          840,
          CuratedVideosPage(
            key: const Key('admin-search-curated'),
            controller: ctrl,
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Filter by group chip
      await tester.tap(find.text('Testimony').first);
      await tester.pumpAndSettle();
      expect(find.text('Edit'), findsOneWidget);

      // Enter search query & tap search button
      await tester.enterText(find.byType(TextField).first, 'grace sermon');
      await tester.pump();
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Search Result Video'), findsOneWidget);

      // Quick-add from search result card pill
      await tester.ensureVisible(find.text('Short'));
      await tester.tap(find.text('Short'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Added'), findsOneWidget);
    });

    testWidgets('SubmitVideoPage searches YouTube, quick-submits, and resets on Submit Another', (tester) async {
      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          SubmitVideoPage(
            initialKind: 'SHORT',
            controller: ctrl,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).first, 'sermon clip');
      await tester.pump();
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Search Result Video'), findsOneWidget);

      // Quick-submit via pill
      await tester.ensureVisible(find.text('Submit Song'));
      await tester.tap(find.text('Submit Song'));
      await tester.pumpAndSettle();
      expect(find.text('Submission Received'), findsOneWidget);

      // Tap Submit Another to reset form
      await tester.tap(find.byType(FilledButton).first);
      await tester.pumpAndSettle();
      expect(find.text('Any Group'), findsOneWidget);
    });

    testWidgets('GroupEditorPage edits existing group and toggles active switch', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            groupsService: _FakeVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tap edit icon on existing Testimony group
      await tester.ensureVisible(find.byIcon(Icons.edit_outlined).first);
      await tester.tap(find.byIcon(Icons.edit_outlined).first);
      await tester.pumpAndSettle();
      expect(find.text('Visible (Active)'), findsOneWidget);
      expect(find.text('Save Changes'), findsOneWidget);

      // Toggle switch and tap Save Changes
      await tester.ensureVisible(find.byType(SwitchListTile));
      await tester.tap(find.byType(SwitchListTile));
      await tester.pump();
      await tester.ensureVisible(find.text('Save Changes'));
      await tester.tap(find.text('Save Changes'));
      await tester.pumpAndSettle();
      expect(find.text('Create Group'), findsWidgets);
    });

    testWidgets('GroupAvatar renders fallback letter and coverUrl', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          400,
          const Scaffold(
            body: Column(
              children: [
                GroupAvatar(label: 'Youth'),
                GroupAvatar(iconName: 'music_note', iconColor: 'red', label: 'Songs'),
              ],
            ),
          ),
        ),
      );
      expect(find.byIcon(Icons.folder_rounded), findsOneWidget);
    });

    testWidgets('SubmitVideoPage displays search and submit error messages', (tester) async {
      final ctrl = CuratedVideosController(
        curatedService: _FailingCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          SubmitVideoPage(controller: ctrl),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Testimony'));
      await tester.pump();
      await tester.enterText(find.byType(TextField).first, 'sermon');
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      expect(find.textContaining('yt failed'), findsOneWidget);
    });

    testWidgets('CuratedVideosPage empty state, error display, and GoRouter navigation', (tester) async {
      final emptyCtrl = CuratedVideosController(
        curatedService: _FailingCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          CuratedVideosPage(
            key: const Key('empty-curated'),
            controller: emptyCtrl,
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('No curated videos here yet'), findsOneWidget);

      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, __) => CuratedVideosPage(
              key: const Key('routed-curated'),
              controller: ctrl,
              authService: _FakeAuthService(isAdmin: true),
            ),
          ),
          GoRoute(
            path: '/curated-videos/:id',
            builder: (ctx, _) => Scaffold(
              body: ElevatedButton(
                onPressed: () => ctx.pop(true),
                child: const Text('PopEdited'),
              ),
            ),
          ),
          GoRoute(
            path: '/video-groups/edit',
            builder: (ctx, _) => Scaffold(
              body: ElevatedButton(
                onPressed: () => ctx.pop(),
                child: const Text('PopGroups'),
              ),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        MaterialApp.router(
          theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
          routerConfig: router,
        ),
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('New'));
      await tester.tap(find.text('New'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('PopGroups'));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('Curated Sermon Clip'));
      await tester.tap(find.text('Curated Sermon Clip'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('PopEdited'));
      await tester.pumpAndSettle();
    });

    testWidgets('GroupEditorPage empty state, icon/color pickers, cancel, and error snackbar', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            key: const Key('empty-failing-groups'),
            groupsService: _EmptyFailingVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('No groups yet'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.church_rounded).first);
      await tester.pump();
      await tester.enterText(find.byType(TextField).first, 'Fail Group');
      await tester.ensureVisible(find.byType(FilledButton).first);
      await tester.tap(find.byType(FilledButton).first);
      await tester.pumpAndSettle();
      expect(find.textContaining('Failed to save group'), findsOneWidget);

      // Cancel edit on populated list
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            key: const Key('cancel-edit-groups'),
            groupsService: _FakeVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byIcon(Icons.edit_outlined).first);
      await tester.tap(find.byIcon(Icons.edit_outlined).first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Cancel'));
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Visible (Active)'), findsNothing);
    });

    testWidgets('AudioSeriesHeader and AudioSeriesListTile render group icon when groupName set', (tester) async {
      const series = AudioSeries(
        id: 'grp-song-1',
        title: 'Hymns of Faith',
        description: 'Curated hymns',
        speaker: 'Various',
        category: 'Songs',
        trackCount: 3,
        groupId: 'grp-1',
        groupName: 'Hymns',
        groupIconName: 'music_note',
        groupIconColor: 'accent',
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          Scaffold(
            body: Column(
              children: [
                AudioSeriesHeader(series: series, onPlayAll: () {}),
                AudioSeriesListTile(series: series, onTap: () {}),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.music_note_rounded), findsNWidgets(3));
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'Channels keeps channel requests and hides video submissions at ${width.toInt()}px',
        (tester) async {
          await tester.binding.setSurfaceSize(Size(width, 900));
          addTearDown(() => tester.binding.setSurfaceSize(null));
          await tester.pumpWidget(_wrapAtWidth(width, const ChannelsScreen()));
          await tester.pumpAndSettle();

          expect(find.byTooltip('New'), findsNothing);
          expect(find.byIcon(Icons.add_rounded), findsNothing);
          expect(tester.takeException(), isNull);

          final requestChannel = find.descendant(
            of: find.byType(FloatingActionButton),
            matching: find.text('Request Channel'),
          );
          expect(requestChannel, findsOneWidget);
          await tester.tap(requestChannel);
          await tester.pumpAndSettle();

          expect(find.byType(RequestChannelBottomSheet), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }

    testWidgets('admin Requests tab shows only channel requests', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          ChannelsScreen(authService: _FakeAuthService(isAdmin: true)),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byTooltip('Add Channel Directly'), findsOneWidget);
      await tester.tap(find.text('Requests'));
      await tester.pumpAndSettle();

      expect(find.text('No channel requests'), findsOneWidget);
      expect(find.text('Video Requests'), findsNothing);
      expect(find.textContaining('Videos ('), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('ContentFilterSheet toggles group chips inside sheet', (tester) async {
      const groups = [
        FilterGroupOption(
          id: 'g1',
          name: 'Testimony',
          iconName: 'church',
          iconColor: 'accent',
        ),
        FilterGroupOption(
          id: 'g2',
          name: 'Worship',
          iconName: 'music_note',
          iconColor: 'blue',
        ),
      ];
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          const Scaffold(
            body: ContentFilterSheet(
              itemNoun: 'videos',
              statusOptions: FilterStatusOption.videoAndShortDefaults,
              initialStatus: 'all',
              groups: groups,
              initialGroupIds: {'g1'},
              channels: [],
              initialChannelIds: {},
              categories: ['All'],
              initialCategory: 'All',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Worship'));
      await tester.pump();
      await tester.tap(find.text('Testimony'));
      await tester.pump();
      expect(find.text('Worship'), findsOneWidget);
    });

    test('Short.fromVideo preserves group fields and DeepLinkService.youtubeVideoId parses URLs', () {
      final v = Video(
        id: 'abc12345678',
        title: 'Sermon Short',
        thumbnailUrl: 'https://img/1.jpg',
        channelId: '',
        channelTitle: 'YouTube',
        publishedAt: DateTime(2026, 1, 1),
        groupId: 'grp-1',
        groupName: 'Youth',
        groupIconName: 'church',
        groupIconColor: 'accent',
        mediaKind: 'SHORT',
      );
      final s = Short.fromVideo(v);
      expect(s.groupId, 'grp-1');
      expect(s.groupName, 'Youth');
      expect(s.groupIconName, 'church');
      expect(s.groupIconColor, 'accent');
      expect(s.mediaKind, 'SHORT');

      expect(
        DeepLinkService.youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
        'dQw4w9WgXcQ',
      );
      expect(
        DeepLinkService.youtubeVideoId('https://youtu.be/dQw4w9WgXcQ'),
        'dQw4w9WgXcQ',
      );
      expect(
        DeepLinkService.youtubeVideoId('https://www.youtube.com/shorts/abc12345678'),
        'abc12345678',
      );
    });

    testWidgets('GroupEditorPage locks non-admin and handles delete Cancel', (tester) async {
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            key: const Key('locked-groups'),
            groupsService: _FakeVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: false),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Admin access required'), findsOneWidget);

      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          GroupEditorPage(
            key: const Key('cancel-del-groups'),
            groupsService: _FakeVideoGroupsService(),
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byIcon(Icons.delete_outline).first);
      await tester.tap(find.byIcon(Icons.delete_outline).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Testimony'), findsOneWidget);
    });

    testWidgets('SubmitVideoPage and CuratedVideosPage handle keyboard submit and isShort tap', (tester) async {
      final shortCtrl = CuratedVideosController(
        curatedService: _ShortSearchCuratedService(),
        groupsService: _FakeVideoGroupsService(),
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          SubmitVideoPage(
            key: const Key('submit-kbd'),
            controller: shortCtrl,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'prayer short');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(find.text('Prayer Clip'), findsOneWidget);
      await tester.ensureVisible(find.text('Submit Short'));
      await tester.tap(find.text('Submit Short'));
      await tester.pumpAndSettle();
      expect(find.text('Submission Received'), findsOneWidget);

      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          CuratedVideosPage(
            key: const Key('curated-kbd'),
            controller: shortCtrl,
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'prayer short');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(find.text('Prayer Clip'), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, 'dQw4w9WgXcQ');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Video'));
      await tester.tap(find.text('Video'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Added'), findsOneWidget);
    });

    testWidgets('AudioSearchDelegate renders GroupAvatar for curated series without coverUrl', (tester) async {
      final delegate = AudioSearchDelegate(const [
          AudioSeries(
            id: 'grp-1',
            title: 'Gospel Hymns',
            description: 'Hymns',
            speaker: 'Choir',
            category: 'Songs',
            trackCount: 4,
            groupId: 'g1',
            groupName: 'Hymns',
            groupIconName: 'music_note',
            groupIconColor: 'accent',
          ),
          AudioSeries(
            id: 'ser-2',
            title: 'Gospel Messages',
            description: 'Sermons',
            speaker: 'Brother',
            category: 'Sermons',
            trackCount: 2,
            coverUrl: 'https://img/s2.jpg',
          ),
        ],
      )..query = 'Gospel';
      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          Builder(
            builder: (ctx) => Scaffold(body: delegate.buildSuggestions(ctx)),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Gospel Hymns'), findsOneWidget);
      expect(find.byIcon(Icons.music_note_rounded), findsOneWidget);
    });

    testWidgets('CuratedVideosPage non-admin routes to Submit and admin taps None & search-via-Add', (tester) async {
      final ctrl = CuratedVideosController(
        curatedService: _FakeCuratedVideosService(),
        groupsService: _FakeVideoGroupsService(),
      );
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, __) => CuratedVideosPage(
              key: const Key('non-admin-router'),
              authService: _FakeAuthService(isAdmin: false),
            ),
          ),
          GoRoute(
            path: '/feed',
            builder: (_, __) => const Scaffold(body: Text('FeedRoutePage')),
          ),
        ],
      );
      await tester.pumpWidget(
        MaterialApp.router(
          theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
          routerConfig: router,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Back to Home'));
      await tester.pumpAndSettle();
      expect(find.text('FeedRoutePage'), findsOneWidget);

      await tester.pumpWidget(
        _wrapAtWidth(
          600,
          CuratedVideosPage(
            key: const Key('admin-none-search'),
            controller: ctrl,
            authService: _FakeAuthService(isAdmin: true),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ungrouped'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'grace teaching');
      await tester.tap(find.byIcon(Icons.search_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Search Result Video'), findsOneWidget);
    });

    testWidgets('CuratedVideoDetailPage supports curated, search, request, and submit modes at 390 and 900 px', (tester) async {
      tester.view.physicalSize = const Size(1200, 2200);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      final fakeSvc = _FakeCuratedVideosService();
      final fakeGroups = _FakeVideoGroupsService();

      // 1. Curated mode at 390px (compact): toggle kind, inline New Group, Save
      await tester.pumpWidget(
        _wrapAtWidth(
          390,
          CuratedVideoDetailPage(
            key: const Key('detail-curated'),
            videoId: 'dQw4w9WgXcQ',
            args: CuratedVideoDetailArgs(
              mode: CuratedDetailMode.curated,
              video: Video(
                id: 'dQw4w9WgXcQ',
                title: 'Detail Curated Video',
                thumbnailUrl: 'https://img/1.jpg',
                channelId: '',
                channelTitle: 'Speaker',
                publishedAt: DateTime(2026, 1, 1),
                duration: '12:34',
                mediaKind: 'VIDEO',
                groupId: 'grp-1',
              ),
            ),
            service: fakeSvc,
            groupsService: fakeGroups,
            authService: _FakeAuthService(isAdmin: true),
            playerBuilder: (_) => const SizedBox.expand(),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Detail Curated Video'), findsOneWidget);
      await tester.tap(find.text('Short'));
      await tester.pump();
      await tester.tap(find.text('New Group'));
      await tester.pump();
      await tester.enterText(find.byType(TextField).first, 'Easter');
      await tester.tap(find.text('Create Group'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(find.text('Ungrouped'));
      await tester.pump();
      await tester.tap(find.text('Remove'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(find.text('Cancel'));
      await tester.pump();
      expect(tester.takeException(), isNull);

      // 2. Search mode at 900px (wide 2-column): switch to Song & Add
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, __) => CuratedVideoDetailPage(
              key: const Key('detail-search'),
              videoId: 'abc12345678',
              args: const CuratedVideoDetailArgs(
                mode: CuratedDetailMode.search,
                searchResult: YoutubeSearchResult(
                  id: 'abc12345678',
                  title: 'Search Detail Video',
                  channelName: 'HeartCry',
                  thumbnail: 'https://img/2.jpg',
                  duration: '42:18',
                ),
                initialKind: 'VIDEO',
                initialGroupId: 'grp-1',
              ),
              service: fakeSvc,
              groupsService: fakeGroups,
              authService: _FakeAuthService(isAdmin: true),
              playerBuilder: (_) => const SizedBox.expand(),
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        _wrapAtWidth(
          900,
          SizedBox(
            width: 900,
            height: 800,
            child: MaterialApp.router(
              theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
              routerConfig: router,
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Search Detail Video'), findsOneWidget);
      await tester.tap(find.text('Song'));
      await tester.pump();
      await tester.tap(find.text('Add'));
      await tester.pump();

      // 3. Request mode: Approve & Reject
      await tester.pumpWidget(
        _wrapAtWidth(
          390,
          CuratedVideoDetailPage(
            key: const Key('detail-request'),
            videoId: 'req12345678',
            args: CuratedVideoDetailArgs(
              mode: CuratedDetailMode.request,
              requestItem: VideoRequestItem(
                id: 'r1',
                youtubeUrl: 'https://youtu.be/req12345678',
                videoId: 'req12345678',
                title: 'Requested Sermon',
                channelName: 'Truth',
                duration: '5:00',
                mediaKind: 'VIDEO',
                suggestedGroupName: 'Grace',
                status: 'PENDING',
                requesterEmail: 'user@example.com',
                createdAt: DateTime(2026, 1, 1),
              ),
            ),
            service: fakeSvc,
            groupsService: fakeGroups,
            authService: _FakeAuthService(isAdmin: true),
            playerBuilder: (_) => const SizedBox.expand(),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Approve'), findsOneWidget);
      expect(find.text('Reject'), findsOneWidget);

      // 4. Submit mode (non-admin): Suggest New + Submit
      await tester.pumpWidget(
        _wrapAtWidth(
          390,
          CuratedVideoDetailPage(
            key: const Key('detail-submit'),
            videoId: 'sub12345678',
            args: const CuratedVideoDetailArgs(
              mode: CuratedDetailMode.submit,
              searchResult: YoutubeSearchResult(
                id: 'sub12345678',
                title: 'Submit Detail Video',
                channelName: 'Worship',
                thumbnail: 'https://img/3.jpg',
                duration: '4:12',
              ),
              initialKind: 'SONG',
            ),
            service: fakeSvc,
            groupsService: fakeGroups,
            authService: _FakeAuthService(isAdmin: false),
            playerBuilder: (_) => const SizedBox.expand(),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Suggest Group'), findsOneWidget);
      await tester.tap(find.text('Suggest New'));
      await tester.pump();
      await tester.enterText(find.byType(TextField).first, 'Hymns');
      await tester.ensureVisible(find.text('Use Suggested Group'));
      await tester.tap(find.text('Use Suggested Group'));
      await tester.pump();
      expect(find.text('Suggested: Hymns'), findsOneWidget);
    });

    test('VideoService updateSubscribedChannelIds with empty set preserves group fetch', () {
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.httpClientAdapter = _MockAdapter((_) => _MockAdapter.json({'videos': []}));
      final vs = VideoService.forTesting(dio: dio);
      vs.updateSubscribedChannelIds({'ch-1'}, triggerRefresh: false);
      vs.updateSubscribedChannelIds({}, triggerRefresh: false);
      expect(vs.videos, isEmpty);
    });
  });
}

class _ShortSearchCuratedService extends _FakeCuratedVideosService {
  @override
  Future<List<YoutubeSearchResult>> searchYoutube(
    String query, {
    int limit = 15,
  }) async =>
      const [
        YoutubeSearchResult(
          id: 'shoRt123456',
          title: 'Prayer Clip',
          channelName: 'Shorts Ch',
          thumbnail: 'https://img.youtube.com/vi/shoRt123456/hqdefault.jpg',
          isShort: true,
        ),
      ];
}

class _EmptyFailingVideoGroupsService extends VideoGroupsService {
  _EmptyFailingVideoGroupsService() : super.forTesting();

  @override
  Future<List<VideoGroup>> fetchAdminGroups() async => const [];

  @override
  Future<VideoGroup> createGroup({
    required String name,
    String? description,
    String? iconName,
    String? iconColor,
    String? coverUrl,
    int? sortOrder,
  }) async =>
      throw Exception('create failed');
}

class _FailingCuratedVideosService extends CuratedVideosService {
  @override
  Future<List<Video>> fetchCuratedVideos({
    String? groupId,
    bool ungrouped = false,
    String? mediaKind,
    String? query,
    int limit = 50,
    int offset = 0,
  }) async =>
      throw Exception('network failed');

  @override
  Future<List<YoutubeSearchResult>> searchYoutube(
    String query, {
    int limit = 15,
  }) async =>
      throw Exception('yt failed');

  @override
  Future<Video> addCuratedVideo({
    required String urlOrId,
    required String mediaKind,
    String? groupId,
    String? newGroupName,
    String? newGroupIconName,
    String? newGroupIconColor,
    String? titleOverride,
  }) async =>
      throw Exception('add failed');

  @override
  Future<VideoRequestItem> submitVideoRequest({
    required String youtubeUrl,
    required String mediaKind,
    String? youtubeVideoId,
    String? title,
    String? thumbnail,
    String? channelName,
    String? duration,
    String? groupId,
    String? suggestedGroupName,
    String? requestedGroupIcon,
    String? note,
  }) async =>
      throw Exception('submit failed');
}

class _MockAdapter implements HttpClientAdapter {
  final ResponseBody Function(RequestOptions options) _handler;
  _MockAdapter(this._handler);

  static ResponseBody json(Object data, {int statusCode = 200}) =>
      ResponseBody.fromString(
        jsonEncode(data),
        statusCode,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async =>
      _handler(options);

  @override
  void close({bool force = false}) {}
}

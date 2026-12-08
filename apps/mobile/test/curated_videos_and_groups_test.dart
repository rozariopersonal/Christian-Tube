import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/models/video_group.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/services/audio_subscription_filter.dart';
import 'package:mobile/features/curated/controllers/curated_videos_controller.dart';
import 'package:mobile/features/curated/screens/curated_videos_page.dart';
import 'package:mobile/features/curated/screens/group_editor_page.dart';
import 'package:mobile/features/curated/screens/submit_video_page.dart';
import 'package:mobile/features/curated/services/curated_videos_service.dart';
import 'package:mobile/features/curated/services/video_groups_service.dart';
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
}

class _FakeCuratedVideosService extends CuratedVideosService {
  @override
  Future<List<Video>> fetchCuratedVideos({
    String? groupId,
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
    String? category,
    String? titleOverride,
    bool syncAudio = true,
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
    String? groupId,
    String? suggestedGroupName,
    String? category,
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
        expect(find.text('Submit'), findsOneWidget);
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
  });
}

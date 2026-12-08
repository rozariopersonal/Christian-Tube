import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/link/share_intent_parser.dart';
import 'package:mobile/core/link/widgets/share_youtube_dialog.dart';
import 'package:mobile/core/models/channel_request.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/models/video_group.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/curated/controllers/curated_videos_controller.dart';
import 'package:mobile/features/curated/services/video_groups_service.dart';
import 'package:mobile/shared/ui/channel_card.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:mocktail/mocktail.dart';

class _MockAuthService extends Mock implements AuthService {}

class _MockCuratedVideosController extends Mock
    implements CuratedVideosController {}

class _MockChannelService extends Mock implements ChannelService {}

class _MockVideoGroupsService extends Mock implements VideoGroupsService {}

void main() {
  setUpAll(() {
    registerFallbackValue(
      ChannelRequest(
        channelUrl: 'https://www.youtube.com/@Grace',
        channelName: 'Grace',
        language: 'en',
        createdAt: DateTime(2026),
      ),
    );
  });

  Widget wrap(Widget child) {
    return MaterialApp(
      theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
      home: Scaffold(body: child),
    );
  }

  YoutubeSearchResult sampleVideo({bool isShort = false}) {
    return YoutubeSearchResult(
      id: isShort ? 'Jm8vR2nQx9E' : 'K9xT4mQ2pLw',
      title: isShort
          ? 'Daily Encouragement in Christ'
          : 'Walking in the Spirit',
      channelName: 'CFC India',
      channelId: 'UCcfc123',
      thumbnail: 'https://img.youtube.com/vi/K9xT4mQ2pLw/hqdefault.jpg',
      duration: isShort ? '0:54' : '42:18',
      isShort: isShort,
      isChannelSynced: true,
    );
  }

  _MockCuratedVideosController buildCuratedMock(YoutubeSearchResult result) {
    final ctrl = _MockCuratedVideosController();
    when(
      () => ctrl.loadGroupsOnly(includeAdminGroups: any(named: 'includeAdminGroups')),
    ).thenAnswer((_) async {});
    when(() => ctrl.searchYoutube(any())).thenAnswer((_) async {});
    when(() => ctrl.state).thenReturn(
      CuratedVideosState(
        youtubeResults: [result],
        groups: const [VideoGroup(id: 'g1', name: 'Sermons')],
      ),
    );
    when(
      () => ctrl.submitVideoRequest(
        youtubeUrl: any(named: 'youtubeUrl'),
        youtubeVideoId: any(named: 'youtubeVideoId'),
        title: any(named: 'title'),
        thumbnail: any(named: 'thumbnail'),
        channelName: any(named: 'channelName'),
        duration: any(named: 'duration'),
        mediaKind: any(named: 'mediaKind'),
        groupId: any(named: 'groupId'),
      ),
    ).thenAnswer((_) async => true);
    when(
      () => ctrl.addCuratedVideo(
        urlOrId: any(named: 'urlOrId'),
        mediaKind: any(named: 'mediaKind'),
        groupId: any(named: 'groupId'),
      ),
    ).thenAnswer(
      (_) async => Video(
        id: result.id,
        title: result.title,
        thumbnailUrl: result.thumbnail,
        channelId: 'UCcfc123',
        channelTitle: result.channelName,
        publishedAt: DateTime(2026),
      ),
    );
    return ctrl;
  }

  group('ShareYoutubeDialog', () {
    testWidgets('user video share renders VideoCard and submits request', (
      tester,
    ) async {
      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(false);
      final ctrl = buildCuratedMock(sampleVideo());

      await tester.pumpWidget(
        wrap(
          ShareYoutubeDialog(
            target: const ParsedShareTarget(
              kind: ShareTargetKind.video,
              normalizedUrl: 'https://www.youtube.com/watch?v=K9xT4mQ2pLw',
              videoId: 'K9xT4mQ2pLw',
            ),
            authService: auth,
            curatedController: ctrl,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Submit Video / Short Request'), findsOneWidget);
      expect(find.byType(VideoCard), findsOneWidget);
      expect(find.text('Video'), findsOneWidget);
      expect(find.text('42:18'), findsAtLeastNWidgets(1));
      expect(find.text('Part of Songs'), findsOneWidget);
      expect(find.byIcon(Icons.favorite_border_rounded), findsNothing);
      expect(find.byIcon(Icons.favorite_rounded), findsNothing);
      expect(find.byIcon(Icons.watch_later_outlined), findsNothing);
      expect(find.byIcon(Icons.watch_later_rounded), findsNothing);
      expect(find.byIcon(Icons.more_vert), findsNothing);
      expect(find.text('Submit Request'), findsOneWidget);

      await tester.ensureVisible(find.text('Submit Request'));
      await tester.pump();
      await tester.tap(find.text('Submit Request'));
      await tester.pump(const Duration(milliseconds: 100));

      verify(
        () => ctrl.submitVideoRequest(
          youtubeUrl: any(named: 'youtubeUrl'),
          youtubeVideoId: 'K9xT4mQ2pLw',
          title: 'Walking in the Spirit',
          thumbnail: any(named: 'thumbnail'),
          channelName: 'CFC India',
          duration: '42:18',
          mediaKind: 'VIDEO',
          groupId: null,
        ),
      ).called(1);
    });

    testWidgets('admin video share renders unified title, Add button, and Part of Songs toggle', (
      tester,
    ) async {
      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(true);
      final ctrl = buildCuratedMock(sampleVideo());

      await tester.pumpWidget(
        wrap(
          ShareYoutubeDialog(
            target: const ParsedShareTarget(
              kind: ShareTargetKind.video,
              normalizedUrl: 'https://www.youtube.com/watch?v=K9xT4mQ2pLw',
              videoId: 'K9xT4mQ2pLw',
            ),
            authService: auth,
            curatedController: ctrl,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Submit Video / Short Request'), findsOneWidget);
      expect(find.text('Add'), findsOneWidget);
      expect(find.text('Part of Songs'), findsOneWidget);

      await tester.ensureVisible(find.text('Part of Songs'));
      await tester.tap(find.text('Part of Songs'));
      await tester.pump();
      expect(find.text('Song'), findsOneWidget);

      await tester.ensureVisible(find.text('Add'));
      await tester.pump();
      await tester.tap(find.text('Add'));
      await tester.pump(const Duration(milliseconds: 100));

      verify(
        () => ctrl.addCuratedVideo(
          urlOrId: 'K9xT4mQ2pLw',
          mediaKind: 'SONG',
          groupId: null,
        ),
      ).called(1);
    });

    testWidgets('short share renders VideoCard preview and Add without overflow at 320px', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(true);
      final ctrl = buildCuratedMock(sampleVideo(isShort: true));

      await tester.pumpWidget(
        wrap(
          ShareYoutubeDialog(
            target: const ParsedShareTarget(
              kind: ShareTargetKind.shortVideo,
              normalizedUrl: 'https://www.youtube.com/shorts/Jm8vR2nQx9E',
              videoId: 'Jm8vR2nQx9E',
            ),
            authService: auth,
            curatedController: ctrl,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Submit Video / Short Request'), findsOneWidget);
      expect(find.byType(VideoCard), findsOneWidget);
      expect(find.text('Short'), findsOneWidget);
      expect(find.text('Part of Songs'), findsNothing);
      expect(find.text('Add'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('channel share renders ChannelCard for admin and user', (
      tester,
    ) async {
      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(true);
      final channelSvc = _MockChannelService();
      when(() => channelSvc.searchYouTubeChannels(any())).thenAnswer(
        (_) async => [
          {
            'id': 'UCgrace1234567890123456',
            'name': 'Grace Fellowship',
            'thumbnail': 'https://img.youtube.com/channel.jpg',
            'subscriberCount': 124000,
            'videoCount': 312,
            'isExisting': false,
          },
        ],
      );
      when(
        () => channelSvc.addChannel(
          channelUrl: any(named: 'channelUrl'),
          name: any(named: 'name'),
        ),
      ).thenAnswer((_) async => true);

      await tester.pumpWidget(
        wrap(
          ShareYoutubeDialog(
            target: const ParsedShareTarget(
              kind: ShareTargetKind.channel,
              normalizedUrl: 'https://www.youtube.com/@GraceFellowship',
            ),
            authService: auth,
            channelService: channelSvc,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Add Channel Directly'), findsOneWidget);
      expect(find.byType(ChannelCard), findsOneWidget);
      expect(find.text('Add & Sync Channel'), findsOneWidget);

      await tester.ensureVisible(find.text('Add & Sync Channel'));
      await tester.pump();
      await tester.tap(find.text('Add & Sync Channel'));
      await tester.pump(const Duration(milliseconds: 100));

      verify(
        () => channelSvc.addChannel(
          channelUrl: 'https://www.youtube.com/channel/UCgrace1234567890123456',
          name: 'Grace Fellowship',
        ),
      ).called(1);
    });

    testWidgets('user channel share submits request and error state allows retry', (
      tester,
    ) async {
      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(false);
      final channelSvc = _MockChannelService();
      var attempts = 0;
      when(() => channelSvc.searchYouTubeChannels(any())).thenAnswer((_) async {
        attempts++;
        if (attempts == 1) return [];
        return [
          {
            'id': 'UCgrace1234567890123456',
            'name': 'Grace Fellowship',
            'thumbnail': 'https://img.youtube.com/channel.jpg',
            'isExisting': false,
          },
        ];
      });
      when(() => channelSvc.submitChannelRequest(any())).thenAnswer((_) async => true);

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
          home: Builder(
            builder: (ctx) => Scaffold(
              body: ElevatedButton(
                onPressed: () => showShareYoutubeDialog(
                  ctx,
                  target: const ParsedShareTarget(
                    kind: ShareTargetKind.channel,
                    normalizedUrl: 'https://www.youtube.com/@GraceFellowship',
                  ),
                  authService: auth,
                  channelService: channelSvc,
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Retry'), findsOneWidget);
      await tester.tap(find.text('Retry'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Request Channel'), findsNWidgets(2));
      final requestBtn = find.widgetWithText(FilledButton, 'Request Channel');
      await tester.ensureVisible(requestBtn);
      await tester.pump();
      await tester.tap(requestBtn);
      await tester.pump(const Duration(milliseconds: 100));

      verify(() => channelSvc.submitChannelRequest(any())).called(1);
    });

    testWidgets('formats raw 500 DioException string cleanly in error state', (
      tester,
    ) async {
      final auth = _MockAuthService();
      when(() => auth.isAdmin).thenReturn(true);
      final ctrl = _MockCuratedVideosController();
      when(
        () => ctrl.loadGroupsOnly(includeAdminGroups: any(named: 'includeAdminGroups')),
      ).thenAnswer((_) async {});
      when(() => ctrl.searchYoutube(any())).thenAnswer((_) async {});
      when(() => ctrl.state).thenReturn(
        const CuratedVideosState(
          youtubeResults: [],
          errorMessage: 'DioException [bad response]: status code of 500',
        ),
      );

      await tester.pumpWidget(
        wrap(
          ShareYoutubeDialog(
            target: const ParsedShareTarget(
              kind: ShareTargetKind.video,
              normalizedUrl: 'https://www.youtube.com/watch?v=K9xT4mQ2pLw',
              videoId: 'K9xT4mQ2pLw',
            ),
            authService: auth,
            curatedController: ctrl,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(
        find.text(
          'Server error (HTTP 500) while extracting YouTube details. Please try again.',
        ),
        findsOneWidget,
      );
    });

    test('formatErrorMessage handles DioException and 404 strings cleanly', () {
      final req = RequestOptions(path: '/api/videos/search-youtube');
      expect(
        ShareYoutubeDialog.formatErrorMessage(
          DioException(
            requestOptions: req,
            response: Response(
              requestOptions: req,
              statusCode: 400,
              data: {'message': ['Bad link']},
            ),
          ),
        ),
        'Bad link',
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage(
          DioException(
            requestOptions: req,
            response: Response(requestOptions: req, statusCode: 404),
          ),
        ),
        contains('does not support YouTube link extraction'),
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage(
          DioException(
            requestOptions: req,
            response: Response(requestOptions: req, statusCode: 503),
          ),
        ),
        'Server returned HTTP 503. Please try again.',
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage(DioException(requestOptions: req)),
        'Network error while extracting YouTube details.',
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage(
          DioException(
            requestOptions: req,
            response: Response(requestOptions: req, statusCode: 429),
          ),
        ),
        'Too many requests. Please wait a moment and try again.',
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage('status code of 429'),
        'Too many requests. Please wait a moment and try again.',
      );
      expect(
        ShareYoutubeDialog.formatErrorMessage('status code of 404'),
        contains('HTTP 404'),
      );
    });

    test('CuratedVideosController.loadGroupsOnly isolates errors', () async {
      final groupsSvc = _MockVideoGroupsService();
      when(() => groupsSvc.fetchAdminGroups())
          .thenAnswer((_) async => const [VideoGroup(id: 'g1', name: 'G1')]);
      when(() => groupsSvc.fetchPublicGroups(forceRefresh: true))
          .thenThrow(Exception('groups down'));

      final ctrl = CuratedVideosController(groupsService: groupsSvc);
      await ctrl.loadGroupsOnly(includeAdminGroups: true);
      expect(ctrl.state.groups, hasLength(1));
      await ctrl.loadGroupsOnly(includeAdminGroups: false);
      expect(ctrl.state.errorMessage, isNull);
      ctrl.dispose();
    });
  });
}

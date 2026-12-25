import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/navigation/navigation_history_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/services/admin_pending_requests_service.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/audio/widgets/mini_audio_player.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/watch/controllers/video_queue_controller.dart';
import 'package:mobile/features/watch/controllers/video_mini_player_controller.dart';
import 'package:mobile/features/watch/widgets/video_mini_player.dart';
import 'package:mobile/features/watch/widgets/video_queue_mini_bar.dart';
import 'package:mobile/layout/main_layout_screen.dart';
import 'package:mocktail/mocktail.dart';

class _MockAuthService extends Mock implements AuthService {}

Video _makeVideo(String id, String title) {
  return Video(
    id: id,
    title: title,
    thumbnailUrl: '',
    channelId: 'ch_1',
    channelTitle: 'Test Channel',
    publishedAt: DateTime(2026, 1, 1),
  );
}

_MockAuthService _createMockAuth({bool isAdmin = false}) {
  final mockAuth = _MockAuthService();
  when(() => mockAuth.currentUser).thenReturn(null);
  when(() => mockAuth.isAuthenticated).thenReturn(false);
  when(() => mockAuth.isAdmin).thenReturn(isAdmin);
  when(() => mockAuth.sessionExpired).thenReturn(false);
  when(() => mockAuth.addListener(any())).thenReturn(null);
  when(() => mockAuth.removeListener(any())).thenReturn(null);
  return mockAuth;
}

Future<GoRouter> _pumpShell(
  WidgetTester tester, {
  required Size size,
  required VideoQueueController queueController,
  String initialLocation = '/feed',
  bool isAdmin = false,
  bool? isWebOverride,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);

  NavigationHistoryService.instance.reset();
  NavigationHistoryService.instance.setInitialTab('/feed');

  final mockAuth = _createMockAuth(isAdmin: isAdmin);

  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      ShellRoute(
        builder: (context, state, child) => MainLayoutScreen(
          authService: mockAuth,
          videoQueueController: queueController,
          isWebOverride: isWebOverride,
          child: child,
        ),
        routes: [
          GoRoute(
            path: '/feed',
            builder: (_, __) => const Scaffold(
              body: Center(child: Text('FEED_PAGE')),
            ),
          ),
          GoRoute(
            path: '/watch/:id',
            builder: (_, state) => Scaffold(
              body: Center(
                child: Text('WATCH_${state.pathParameters['id']}'),
              ),
            ),
          ),
          GoRoute(
            path: '/audio/series/:id',
            builder: (_, state) => Scaffold(
              body: Center(
                child: Text('AUDIO_SERIES_${state.pathParameters['id']}'),
              ),
            ),
          ),
        ],
      ),
    ],
  );
  addTearDown(router.dispose);

  await tester.pumpWidget(
    MaterialApp.router(
      theme: ThemeData(extensions: const [AppTokens.light]),
      routerConfig: router,
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

void main() {
  group('MainLayoutScreen VideoQueueMiniBar integration', () {
    testWidgets('does not dock the video mini-player on mobile', (tester) async {
      final controller = VideoQueueController();
      VideoMiniPlayerController.instance.minimize(
        videoId: 'v1',
        video: _makeVideo('v1', 'Grace Abounds Sermon'),
        position: 30,
        isPlaying: true,
      );
      addTearDown(VideoMiniPlayerController.instance.dismiss);

      await _pumpShell(
        tester,
        size: const Size(400, 800),
        queueController: controller,
      );

      expect(find.text('FEED_PAGE'), findsOneWidget);
      expect(find.byType(VideoMiniPlayerDock), findsNothing);
    });

    testWidgets('docks the video mini-player when web support is enabled',
        (tester) async {
      final controller = VideoQueueController();
      VideoMiniPlayerController.instance.minimize(
        videoId: 'v1',
        video: _makeVideo('v1', 'Grace Abounds Sermon'),
        position: 30,
        isPlaying: true,
      );
      addTearDown(VideoMiniPlayerController.instance.dismiss);

      await _pumpShell(
        tester,
        size: const Size(400, 800),
        queueController: controller,
        isWebOverride: true,
      );

      expect(find.byType(VideoMiniPlayerDock), findsOneWidget);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'shows VideoQueueMiniBar on /feed at ${width.toInt()}dp without overflow when visible',
        (tester) async {
          final controller = VideoQueueController();
          controller.playNow(_makeVideo('v1', 'Grace Abounds Sermon'));

          await _pumpShell(
            tester,
            size: Size(width, 800),
            queueController: controller,
            initialLocation: '/feed',
          );

          expect(find.text('FEED_PAGE'), findsOneWidget);
          expect(find.byType(VideoQueueMiniBar), findsOneWidget);
          expect(find.text('Grace Abounds Sermon'), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }

    testWidgets(
      'hides VideoQueueMiniBar when isMiniBarVisible is false on compact and expanded',
      (tester) async {
        final controller = VideoQueueController();

        await _pumpShell(
          tester,
          size: const Size(320, 800),
          queueController: controller,
          initialLocation: '/feed',
        );

        expect(find.text('FEED_PAGE'), findsOneWidget);
        expect(find.text('Play Now · 1/1'), findsNothing);

        // Show via playNow, then dismiss.
        controller.playNow(_makeVideo('v1', 'Morning Devotion'));
        await tester.pumpAndSettle();
        expect(find.text('Morning Devotion'), findsOneWidget);

        controller.dismissMiniBar();
        await tester.pumpAndSettle();
        expect(find.text('Morning Devotion'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'hides VideoQueueMiniBar on /watch/:id even when isMiniBarVisible is true (compact and expanded)',
      (tester) async {
        final controller = VideoQueueController();
        controller.playNow(_makeVideo('v1', 'Active Queue Video'));

        // Expanded (840dp) uses AppNavMode.rail on /watch/:id in portrait,
        // so MainLayoutScreen must explicitly suppress VideoQueueMiniBar.
        final router = await _pumpShell(
          tester,
          size: const Size(840, 900),
          queueController: controller,
          initialLocation: '/feed',
        );

        expect(find.byType(VideoQueueMiniBar), findsOneWidget);
        expect(find.text('Active Queue Video'), findsOneWidget);

        router.go('/watch/v1');
        await tester.pumpAndSettle();

        expect(find.text('WATCH_v1'), findsOneWidget);
        expect(find.byType(VideoQueueMiniBar), findsNothing);
        expect(find.text('Active Queue Video'), findsNothing);
        expect(tester.takeException(), isNull);

        // Also verify compact /watch/:id hides it cleanly.
        await _pumpShell(
          tester,
          size: const Size(320, 800),
          queueController: controller,
          initialLocation: '/watch/v1',
        );

        expect(find.text('WATCH_v1'), findsOneWidget);
        expect(find.byType(VideoQueueMiniBar), findsNothing);
        expect(find.text('Active Queue Video'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'shows MiniAudioPlayer on compact /audio/series/:id when AppNavMode.hidden is active',
      (tester) async {
        final controller = VideoQueueController();
        const track = AudioTrack(
          id: 't1',
          title: 'Walking in the Light',
          seriesId: 's1',
          seriesTitle: 'Living by Faith',
          speaker: 'Zac Poonen',
          durationSeconds: 1800,
          audioUrl: 'https://www.cfcindia.org/01.mp3',
        );
        AudioPlayerController.instance.setStateForTesting(
          const AudioPlayerState(
            status: AudioPlaybackStatus.playing,
            currentTrack: track,
            isMiniPlayerVisible: true,
          ),
        );
        addTearDown(() {
          AudioPlayerController.instance.setStateForTesting(
            const AudioPlayerState(),
          );
        });

        await _pumpShell(
          tester,
          size: const Size(320, 800),
          queueController: controller,
          initialLocation: '/audio/series/s1',
        );

        expect(find.text('AUDIO_SERIES_s1'), findsOneWidget);
        expect(find.byType(MiniAudioPlayer), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'shows admin pending requests badge on SyncAvatarButton at 840dp',
      (tester) async {
        AdminPendingRequestsService.instance.setCountsForTesting(2, 1);
        addTearDown(AdminPendingRequestsService.instance.clear);

        await _pumpShell(
          tester,
          size: const Size(840, 800),
          queueController: VideoQueueController(),
          isAdmin: true,
        );
        expect(find.text('3'), findsOneWidget);
      },
    );
  });
}

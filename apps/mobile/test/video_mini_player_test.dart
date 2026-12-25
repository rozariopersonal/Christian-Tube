import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/audio/controllers/audio_player_controller.dart';
import 'package:mobile/features/audio/models/playback_state.dart';
import 'package:mobile/features/watch/controllers/video_mini_player_controller.dart';
import 'package:mobile/features/watch/controllers/video_mini_player_policy.dart';
import 'package:mobile/features/watch/video_player_screen.dart';
import 'package:mobile/features/watch/widgets/video_mini_player.dart';

final sampleVideo = Video(
  id: 'first',
  title: 'A sermon',
  thumbnailUrl: '',
  channelId: 'channel',
  channelTitle: 'Channel',
  publishedAt: DateTime.fromMillisecondsSinceEpoch(0),
);

void main() {
  test('video mini-player availability is limited to Flutter web', () {
    expect(isVideoMiniPlayerEnabled(isWeb: false), isFalse);
    expect(isVideoMiniPlayerEnabled(isWeb: true), isTrue);
  });

  test('retains playback, ignores stale events and protects playlist', () {
    final controller = VideoMiniPlayerController();
    addTearDown(controller.dispose);
    var notifications = 0;
    controller.addListener(() => notifications++);
    final playlist = [sampleVideo];
    controller.minimize(
      videoId: 'first',
      video: sampleVideo,
      position: double.nan,
      isPlaying: true,
      playlist: playlist,
      playlistTitle: 'Sermons',
    );
    final first = controller.session!;
    playlist.clear();
    expect(first.position, 0);
    expect(first.playlist, [sampleVideo]);
    expect(() => first.playlist!.clear(), throwsUnsupportedError);
    expect(first.title, 'A sermon');
    controller.updatePosition(first.id, const Duration(milliseconds: 1250));
    expect(controller.session!.position, 1.25);
    expect(notifications, 1);
    controller.updatePosition(first.id, const Duration(seconds: -1));
    controller.updatePlayback(first.id, false);
    controller.updatePlayback(first.id, false);
    expect(notifications, 2);
    controller.minimize(videoId: 'second', position: 12, isPlaying: true);
    controller.updatePosition(first.id, const Duration(seconds: 99));
    controller.updatePlayback(first.id, false);
    expect(controller.session!.videoId, 'second');
    expect(controller.session!.position, 12);
    expect(controller.session!.isPlaying, isTrue);
    expect(controller.take()!.videoId, 'second');
    expect(controller.take(), isNull);
    controller.dismiss();
    expect(controller.session, isNull);
  });

  testWidgets('saves progress periodically and flushes on dismissal',
      (tester) async {
    final saves = <(String, double)>[];
    final controller =
        VideoMiniPlayerController(onSavePosition: (id, position) async {
      saves.add((id, position));
    });
    controller.minimize(videoId: 'first', position: 2, isPlaying: true);
    final id = controller.session!.id;
    controller.updatePosition(id, const Duration(seconds: 3));
    controller.updatePosition(id, const Duration(seconds: 4));
    await tester.pump(const Duration(seconds: 30));
    expect(saves, [('first', 4.0)]);
    controller.updatePosition(id, const Duration(seconds: 6));
    controller.dismiss();
    expect(saves.last, ('first', 6.0));
    controller.dispose();
    await tester.pump(const Duration(seconds: 6));
    expect(saves.length, 2);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final (name, tokens) in [
      ('light', AppTokens.light),
      ('dark', AppTokens.dark),
      (
        'AMOLED',
        AppTokens.dark.copyWith(background: Colors.black, surface: Colors.black)
      ),
    ]) {
      testWidgets('dock fits $width with $name theme', (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final controller = VideoMiniPlayerController();
        addTearDown(controller.dispose);
        controller.minimize(
            videoId: 'first', video: sampleVideo, position: 8, isPlaying: true);
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(1.4)),
            child: child!,
          ),
          home: Scaffold(
            body: const Text('Page'),
            bottomNavigationBar: VideoMiniPlayerDock(
              controllerOverride: controller,
              playerBuilder: (session, position, playback, ended) =>
                  const SizedBox(key: ValueKey('fake-player')),
            ),
          ),
        ));
        expect(find.byKey(const ValueKey('fake-player')), findsOneWidget);
        expect(find.byTooltip('Pause video'), findsOneWidget);
        await tester.tap(find.byTooltip('Pause video'));
        await tester.pump();
        expect(controller.session!.isPlaying, isFalse);
        await tester.tap(find.byTooltip('Play video'));
        await tester.pump();
        expect(controller.session!.isPlaying, isTrue);
        await tester.tap(find.byTooltip('Close mini-player'));
        await tester.pump();
        expect(controller.session, isNull);
        expect(find.byKey(const ValueKey('fake-player')), findsNothing);
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('mini-player persists across pages and expands with its position',
      (tester) async {
    final controller = VideoMiniPlayerController();
    addTearDown(controller.dispose);
    Object? restored;
    controller.minimize(
        videoId: 'first', video: sampleVideo, position: 12, isPlaying: false);
    final router = GoRouter(
      initialLocation: '/feed',
      routes: [
        ShellRoute(
          builder: (context, state, child) => Scaffold(
            body: child,
            bottomNavigationBar: VideoMiniPlayerDock(
              controllerOverride: controller,
              playerBuilder: (session, position, playback, ended) =>
                  const SizedBox(key: ValueKey('fake-player')),
            ),
          ),
          routes: [
            GoRoute(
                path: '/feed', builder: (context, state) => const Text('Feed')),
            GoRoute(
                path: '/bible',
                builder: (context, state) => const Text('Bible')),
            GoRoute(
                path: '/watch/:id',
                builder: (_, state) {
                  restored = state.extra;
                  return Text('Watch ${state.pathParameters['id']}');
                }),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(
      theme: ThemeData(extensions: const [AppTokens.light]),
      routerConfig: router,
    ));
    await tester.pumpAndSettle();
    final player = tester.element(find.byKey(const ValueKey('fake-player')));
    router.go('/bible');
    await tester.pumpAndSettle();
    expect(find.text('Bible'), findsOneWidget);
    expect(tester.element(find.byKey(const ValueKey('fake-player'))),
        same(player));
    await tester.tap(find.byTooltip('Expand video'));
    await tester.pumpAndSettle();
    expect(find.text('Watch first'), findsOneWidget);
    final extra = router.state.uri;
    expect(extra.path, '/watch/first');
    expect(restored, containsPair('start', 12.0));
    expect(restored, containsPair('autoPlay', false));
    expect(restored, containsPair('video', sampleVideo));
    expect(controller.session, isNull);
  });

  testWidgets('hidden surfaces, audio and app background pause the mini-player',
      (tester) async {
    final controller = VideoMiniPlayerController();
    addTearDown(controller.dispose);
    final audio = AudioPlayerController.instance;
    addTearDown(() => audio.setStateForTesting(const AudioPlayerState()));
    controller.minimize(videoId: 'first', position: 1, isPlaying: true);
    var visible = true;
    var watchRoute = false;
    late StateSetter rebuild;
    await tester.pumpWidget(MaterialApp(
      home: StatefulBuilder(builder: (context, setState) {
        rebuild = setState;
        return VideoMiniPlayerCoordinator(
          controller: controller,
          visible: visible,
          watchRoute: watchRoute,
          child: const Scaffold(body: Text('Page')),
        );
      }),
    ));
    rebuild(() => visible = false);
    await tester.pump();
    await tester.pump();
    expect(controller.session!.isPlaying, isFalse);
    controller.updatePlayback(controller.session!.id, true);
    rebuild(() => visible = true);
    await tester.pump();
    audio.setStateForTesting(
        const AudioPlayerState(status: AudioPlaybackStatus.playing));
    expect(controller.session!.isPlaying, isFalse);
    audio.setStateForTesting(const AudioPlayerState());
    controller.updatePlayback(controller.session!.id, true);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    expect(controller.session!.isPlaying, isFalse);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    rebuild(() => watchRoute = true);
    await tester.pump();
    await tester.pump();
    expect(controller.session, isNull);
  });

  testWidgets('player events update only the current session and close on end',
      (tester) async {
    final completions = <String>[];
    final controller = VideoMiniPlayerController(onComplete: (id) async {
      completions.add(id);
    });
    addTearDown(controller.dispose);
    controller.minimize(videoId: 'first', position: 0, isPlaying: true);
    late ValueChanged<Duration> position;
    late ValueChanged<bool> playback;
    late VoidCallback ended;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          bottomNavigationBar: VideoMiniPlayerDock(
        controllerOverride: controller,
        playerBuilder: (session, onPosition, onPlayback, onEnded) {
          position = onPosition;
          playback = onPlayback;
          ended = onEnded;
          return const SizedBox();
        },
      )),
    ));
    position(const Duration(seconds: 15));
    playback(false);
    playback(true);
    expect(controller.session!.isPlaying, isTrue);
    playback(false);
    expect(controller.session!.position, 15);
    expect(controller.session!.isPlaying, isFalse);
    final oldPosition = position;
    final oldPlayback = playback;
    final oldEnded = ended;
    controller.minimize(videoId: 'second', position: 4, isPlaying: false);
    oldPosition(const Duration(seconds: 99));
    oldPlayback(true);
    oldEnded();
    expect(controller.session!.videoId, 'second');
    expect(controller.session!.position, 4);
    expect(controller.session!.isPlaying, isFalse);
    await tester.pump();
    ended();
    expect(controller.session, isNull);
    expect(completions, ['second']);
  });

  testWidgets('default player renders and hides when space is too narrow',
      (tester) async {
    final controller = VideoMiniPlayerController();
    addTearDown(controller.dispose);
    controller.minimize(videoId: 'first', position: 0, isPlaying: false);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          body: Column(children: [
        SizedBox(
            width: 190,
            child: VideoMiniPlayerDock(controllerOverride: controller)),
        SizedBox(
            width: 320,
            child: VideoMiniPlayerDock(controllerOverride: controller)),
      ])),
    ));
    expect(find.byTooltip('Expand video'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final direct in [false, true]) {
    testWidgets('mobile watch page does not expose video mini-player',
        (tester) async {
      resetSharedMiniPlayer();
      addTearDown(resetSharedMiniPlayer);
      tester.view.physicalSize =
          direct ? const Size(320, 900) : const Size(840, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: direct ? '/watch/first' : '/feed',
        routes: [
          GoRoute(
              path: '/feed',
              builder: (context, state) => const Scaffold(body: Text('Feed'))),
          GoRoute(
              path: '/watch/:id',
              builder: (context, state) => VideoPlayerScreen(
                    videoId: 'first',
                    initialVideo: sampleVideo,
                    initialRelatedVideos: const [],
                    startSeconds: 12,
                  )),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(
        theme: ThemeData(extensions: const [AppTokens.light]),
        routerConfig: router,
      ));
      if (!direct) {
        router.push('/watch/first');
        await tester.pumpAndSettle();
      }
      await tester.pumpAndSettle();
      expect(find.text('Minimize player'), findsNothing);
      expect(find.byKey(const ValueKey('minimize-video')), findsNothing);
      expect(router.state.uri.path, '/watch/first');
      expect(VideoMiniPlayerController.instance.session, isNull);
    });
  }

  for (final width in [320.0, 840.0]) {
    testWidgets('web watch page keeps video mini-player at ${width.toInt()}dp',
        (tester) async {
      resetSharedMiniPlayer();
      addTearDown(resetSharedMiniPlayer);
      tester.view.physicalSize = Size(width, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(
        initialLocation: '/watch/first',
        routes: [
          GoRoute(
            path: '/feed',
            builder: (context, state) => const Scaffold(body: Text('Feed')),
          ),
          GoRoute(
            path: '/watch/:id',
            builder: (context, state) => VideoPlayerScreen(
              videoId: 'first',
              initialVideo: sampleVideo,
              initialRelatedVideos: const [],
              startSeconds: 12,
              isWebOverride: true,
            ),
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

      final minimize = find.text('Minimize player');
      await tester.ensureVisible(minimize);
      await tester.tap(minimize);
      await tester.pumpAndSettle();

      expect(find.text('Feed'), findsOneWidget);
      expect(VideoMiniPlayerController.instance.session!.videoId, 'first');
    });
  }
}

void resetSharedMiniPlayer() => VideoMiniPlayerController.instance.dismiss();

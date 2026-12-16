import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/layout/shell_back_handler.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/watch/video_player_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void _setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData _testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final orientationCalls = <List<String>>[];
  final uiModeCalls = <String>[];

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    orientationCalls.clear();
    uiModeCalls.clear();

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'SystemChrome.setPreferredOrientations') {
        final args = (call.arguments as List).cast<String>();
        orientationCalls.add(args);
      } else if (call.method == 'SystemChrome.setEnabledSystemUIMode') {
        uiModeCalls.add(call.arguments.toString());
      }
      return null;
    });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
  });

  final sampleVideo = Video(
    hasCaptions: true,
    id: 'test_video_m1',
    title: 'Test Sermon',
    description: 'Description',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    channelTitle: 'Grace Community',
    channelId: 'channel_1',
    viewCount: 100,
    publishedAt: DateTime(2025, 1, 1),
    duration: '15:00',
  );

  Widget createSubject() {
    return MaterialApp(
      theme: _testTheme(),
      home: VideoPlayerScreen(
        videoId: sampleVideo.id,
        initialVideo: sampleVideo,
      ),
    );
  }

  group('VideoPlayerScreen fullscreen exit & orientation lifecycle (M-1)', () {
    testWidgets('back exits a pushed fullscreen player before leaving its route',
        (tester) async {
      _setSurfaceSize(tester, 844, 390);
      final router = GoRouter(
        initialLocation: '/feed',
        routes: [
          ShellRoute(
            builder: (_, state, child) =>
                ShellBackHandler(path: state.uri.path, child: child),
            routes: [
              GoRoute(path: '/feed', builder: (_, __) => const Text('feed')),
              GoRoute(
                path: '/watch/:id',
                builder: (_, __) => VideoPlayerScreen(
                  videoId: sampleVideo.id,
                  initialVideo: sampleVideo,
                ),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(MaterialApp.router(
        theme: _testTheme(),
        routerConfig: router,
      ));
      await tester.pump();
      router.push('/watch/${sampleVideo.id}');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(VideoPlayerScreen), findsOneWidget);
      expect(find.text('Ask AI'), findsNothing);

      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byType(VideoPlayerScreen), findsOneWidget);
      expect(find.text('Ask AI'), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('feed'), findsOneWidget);
    });

    testWidgets('dispose restores all orientations and edgeToEdge mode',
        (tester) async {
      _setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 100));

      orientationCalls.clear();
      uiModeCalls.clear();

      // Unmount VideoPlayerScreen to trigger dispose()
      await tester.pumpWidget(MaterialApp(
        theme: _testTheme(),
        home: const SizedBox.shrink(),
      ));
      await tester.pump();

      expect(orientationCalls, isNotEmpty);
      expect(
        orientationCalls.last,
        unorderedEquals([
          'DeviceOrientation.portraitUp',
          'DeviceOrientation.portraitDown',
          'DeviceOrientation.landscapeLeft',
          'DeviceOrientation.landscapeRight',
        ]),
      );
      expect(
        uiModeCalls.any((arg) => arg.contains('edgeToEdge')),
        isTrue,
      );
    });

    testWidgets(
        'exiting phone landscape fullscreen keeps latch across portrait cooldown and does not re-enter fullscreen',
        (tester) async {
      // Start in phone landscape -> auto-enters fullscreen
      _setSurfaceSize(tester, 844, 390);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Ask AI'), findsNothing);

      orientationCalls.clear();

      // Trigger back navigation (PopScope) to exit fullscreen
      final nav = Navigator.of(tester.element(find.byType(VideoPlayerScreen)));
      await nav.maybePop();
      await tester.pump();

      // Exited fullscreen and locked portrait during cooldown
      expect(find.text('Ask AI'), findsOneWidget);
      expect(
        orientationCalls.last,
        unorderedEquals([
          'DeviceOrientation.portraitUp',
          'DeviceOrientation.portraitDown',
        ]),
      );

      // Simulate OS rotating to portrait during the 500ms cooldown
      _setSurfaceSize(tester, 390, 844);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 200));

      // Advance past the 500ms cooldown -> DeviceOrientation.values restored
      await tester.pump(const Duration(milliseconds: 400));
      expect(
        orientationCalls.last,
        unorderedEquals([
          'DeviceOrientation.portraitUp',
          'DeviceOrientation.portraitDown',
          'DeviceOrientation.landscapeLeft',
          'DeviceOrientation.landscapeRight',
        ]),
      );

      // Simulate physical phone still held in landscape -> must NOT loop back into fullscreen
      _setSurfaceSize(tester, 844, 390);
      await tester.pumpWidget(createSubject());
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Ask AI'), findsOneWidget);
    });
  });
}

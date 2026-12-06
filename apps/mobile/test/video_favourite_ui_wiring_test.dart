import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/feed/video_feed_screen.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:mobile/features/watch/video_player_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

ThemeData _testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    UserService().resetFavouriteForTesting();
  });

  final sampleVideo = Video(
    id: 'cp1_vid_1',
    title: 'Walk in the Light',
    description: 'Teaching on walking in the light.',
    thumbnailUrl: 'https://example.com/cp1_vid_1.jpg',
    channelTitle: 'Grace Fellowship',
    channelId: 'ch_1',
    viewCount: 4200,
    publishedAt: DateTime(2026, 1, 15),
    duration: '18:20',
  );

  testWidgets(
      'CP-1: VideoPlayerScreen passes video snapshot to UserService.setVideoFavourite and toggles cleanly',
      (tester) async {
    tester.view.physicalSize = const Size(1000, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: VideoPlayerScreen(
          videoId: sampleVideo.id,
          initialVideo: sampleVideo,
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 200));

    expect(UserService().isVideoFavourite(sampleVideo.id), isFalse);
    expect(find.text('Favourite'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);

    await tester.tap(find.text('Favourite'));
    await tester.pump(const Duration(milliseconds: 100));

    expect(UserService().isVideoFavourite(sampleVideo.id), isTrue);
    expect(
      UserService().getFavouriteVideoSnapshots().map((v) => v.id),
      contains(sampleVideo.id),
    );
    expect(
      UserService().getFavouriteVideoSnapshots().first.title,
      equals(sampleVideo.title),
    );
    expect(find.text('Favourite'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_rounded), findsOneWidget);

    // Tapping again removes favourite and the snapshot
    await tester.tap(find.text('Favourite'));
    await tester.pump(const Duration(milliseconds: 100));

    expect(UserService().isVideoFavourite(sampleVideo.id), isFalse);
    expect(UserService().getFavouriteVideoSnapshots(), isEmpty);
    expect(find.text('Favourite'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);
  });

  testWidgets(
      'CP-1: VideoFeedScreen Favourite filter displays locally saved favourite video snapshot even when feed is empty',
      (tester) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await UserService().setVideoFavourite(
      sampleVideo.id,
      true,
      video: sampleVideo,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: const VideoFeedScreen(),
      ),
    );
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.text('Favourite'));
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text(sampleVideo.title), findsOneWidget);
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/utils/formatters.dart';
import 'package:mobile/shared/ui/recommendation_video_card.dart';
import 'package:mobile/shared/ui/search_video_card.dart';
import 'package:mobile/shared/ui/video_card.dart';

ThemeData _testTheme() {
  return ThemeData(
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
    extensions: const [AppTokens.light],
  );
}

Video _makeVideo({required int viewCount}) {
  return Video(
    id: 'vid-1',
    title: 'Grace and Truth',
    description: 'Sermon',
    thumbnailUrl: '',
    channelId: 'ch-1',
    channelTitle: 'Grace Church',
    publishedAt: DateTime.now().subtract(const Duration(days: 5)),
    duration: '12:34',
    viewCount: viewCount,
  );
}

void main() {
  group('Formatters.formatPublishedAndViews', () {
    test('omits views when viewCount <= 0', () {
      final date = DateTime.now().subtract(const Duration(days: 5));
      expect(
        Formatters.formatPublishedAndViews(
          date,
          0,
          channelTitle: 'Grace Church',
        ),
        'Grace Church • ${Formatters.formatTimeAgo(date)}',
      );
      expect(
        Formatters.formatPublishedAndViews(date, 0),
        Formatters.formatTimeAgo(date),
      );
    });

    test('shows view count after published time when viewCount > 0', () {
      final date = DateTime.now().subtract(const Duration(days: 5));
      expect(
        Formatters.formatPublishedAndViews(
          date,
          1200,
          channelTitle: 'Grace Church',
        ),
        'Grace Church • ${Formatters.formatTimeAgo(date)} • 1.2K views',
      );
      expect(
        Formatters.formatPublishedAndViews(date, 1200),
        '${Formatters.formatTimeAgo(date)} • 1.2K views',
      );
    });
  });

  testWidgets('VideoCard shows channel and time only when viewCount == 0',
      (tester) async {
    final video = _makeVideo(viewCount: 0);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(body: VideoCard(video: video, onTap: () {})),
      ),
    );

    expect(
      find.text('Grace Church • ${Formatters.formatTimeAgo(video.publishedAt)}'),
      findsOneWidget,
    );
    expect(find.textContaining('views'), findsNothing);
  });

  testWidgets(
      'VideoCard shows channel, time, and view count when viewCount > 0',
      (tester) async {
    final video = _makeVideo(viewCount: 1200);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(body: VideoCard(video: video, onTap: () {})),
      ),
    );

    expect(
      find.text(
        'Grace Church • ${Formatters.formatTimeAgo(video.publishedAt)} • 1.2K views',
      ),
      findsOneWidget,
    );
  });

  testWidgets(
      'SearchVideoCard shows channel and time only when viewCount == 0, and views after time when > 0',
      (tester) async {
    final zeroVideo = _makeVideo(viewCount: 0);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(body: SearchVideoCard(video: zeroVideo)),
      ),
    );

    expect(find.text('Grace Church'), findsOneWidget);
    expect(
      find.text(Formatters.formatTimeAgo(zeroVideo.publishedAt)),
      findsOneWidget,
    );
    expect(find.textContaining('views'), findsNothing);

    final viewedVideo = _makeVideo(viewCount: 2500);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(body: SearchVideoCard(video: viewedVideo)),
      ),
    );

    expect(
      find.text('${Formatters.formatTimeAgo(viewedVideo.publishedAt)} • 2.5K views'),
      findsOneWidget,
    );
  });

  testWidgets(
      'RecommendationVideoCard shows channel, time, and optional views after time',
      (tester) async {
    final zeroVideo = _makeVideo(viewCount: 0);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: RecommendationVideoCard(video: zeroVideo, onTap: () {}),
        ),
      ),
    );

    expect(
      find.text('Grace Church • ${Formatters.formatTimeAgo(zeroVideo.publishedAt)}'),
      findsOneWidget,
    );

    final viewedVideo = _makeVideo(viewCount: 1500);
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: RecommendationVideoCard(video: viewedVideo, onTap: () {}),
        ),
      ),
    );

    expect(
      find.text(
        'Grace Church • ${Formatters.formatTimeAgo(viewedVideo.publishedAt)} • 1.5K views',
      ),
      findsOneWidget,
    );
  });
}

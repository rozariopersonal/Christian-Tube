import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/utils/formatters.dart';
import 'package:mobile/shared/ui/recommendation_video_card.dart';
import 'package:mobile/shared/ui/search_video_card.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

    expect(find.text('Grace Church'), findsOneWidget);
    expect(find.text(Formatters.formatTimeAgo(video.publishedAt)), findsOneWidget);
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

    expect(find.text('Grace Church'), findsOneWidget);
    expect(
      find.text('${Formatters.formatTimeAgo(video.publishedAt)} • 1.2K views'),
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

  testWidgets(
      'VideoCard places title on first row and avatar, metadata, and menu on second row',
      (tester) async {
    final video = Video(
      id: 'vid-wide',
      title: 'Short Title',
      description: 'Sermon',
      thumbnailUrl: '',
      channelId: 'ch-1',
      channelTitle: 'CFC Daily Devotions - Zac Poonen',
      publishedAt: DateTime.now().subtract(const Duration(days: 18)),
      duration: '9:21',
      viewCount: 1200,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: SizedBox(
            width: 360,
            child: VideoCard(video: video, onTap: () {}),
          ),
        ),
      ),
    );

    final titleRect = tester.getRect(find.text('Short Title'));
    final avatarRect = tester.getRect(find.byType(CircleAvatar));
    final heartButtonRect = tester.getRect(
      find.ancestor(
        of: find.byIcon(Icons.favorite_border_rounded),
        matching: find.byType(IconButton),
      ),
    );
    final watchLaterButtonRect = tester.getRect(
      find.ancestor(
        of: find.byIcon(Icons.watch_later_outlined),
        matching: find.byType(IconButton),
      ),
    );
    final menuButtonRect = tester.getRect(
      find.ancestor(
        of: find.byIcon(Icons.more_vert),
        matching: find.byType(IconButton),
      ),
    );
    final channelRect = tester.getRect(find.text(video.channelTitle));
    final timeViewsRect = tester.getRect(
      find.text(
        Formatters.formatPublishedAndViews(
          video.publishedAt,
          video.viewCount,
        ),
      ),
    );

    // First row: title starts at the left margin above the avatar row.
    expect(titleRect.left, equals(avatarRect.left));
    expect(titleRect.bottom, lessThan(avatarRect.top));

    // Second section: channel name above time/views, flanked by avatar on left
    // and heart + Watch Later + three-dot menu centered on the right.
    expect(avatarRect.right, lessThan(channelRect.left));
    expect(channelRect.left, equals(timeViewsRect.left));
    expect(channelRect.bottom, lessThan(timeViewsRect.top));
    expect(channelRect.right, lessThanOrEqualTo(heartButtonRect.left));
    expect(timeViewsRect.right, lessThanOrEqualTo(heartButtonRect.left));
    expect(heartButtonRect.right, lessThanOrEqualTo(watchLaterButtonRect.left));
    expect(watchLaterButtonRect.right, lessThanOrEqualTo(menuButtonRect.left));
    expect(heartButtonRect.center.dy, closeTo(avatarRect.center.dy, 1.0));
    expect(watchLaterButtonRect.center.dy, closeTo(avatarRect.center.dy, 1.0));
    expect(menuButtonRect.center.dy, closeTo(avatarRect.center.dy, 1.0));
  });

  testWidgets('VideoCard heart, watch later, and options actions work on tap',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final video = _makeVideo(viewCount: 1200);
    var optionsTapped = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: VideoCard(
            video: video,
            onTap: () {},
            onOptionTap: () => optionsTapped = true,
          ),
        ),
      ),
    );

    // Tap heart to like and again to unlike.
    await tester.tap(find.byIcon(Icons.favorite_border_rounded));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.favorite_rounded), findsOneWidget);

    await tester.tap(find.byIcon(Icons.favorite_rounded));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.favorite_border_rounded), findsOneWidget);

    // Tap watch later to save and again to remove.
    await tester.tap(find.byIcon(Icons.watch_later_outlined));
    await tester.pumpAndSettle();
    final watchLaterActiveFinder = find.descendant(
      of: find.byType(IconButton),
      matching: find.byIcon(Icons.watch_later_rounded),
    );
    expect(watchLaterActiveFinder, findsOneWidget);
    expect(find.text('Saved to Watch Later'), findsOneWidget);

    await tester.pump(const Duration(seconds: 3));
    await tester.tap(watchLaterActiveFinder);
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.watch_later_outlined), findsOneWidget);
    expect(find.text('Removed from Watch Later'), findsOneWidget);

    // Tap three-dot menu with custom onOptionTap.
    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();
    expect(optionsTapped, isTrue);

    // Tap three-dot menu without onOptionTap opens VideoOptionsBottomSheet.
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: VideoCard(video: video, onTap: () {}),
        ),
      ),
    );
    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();
    expect(find.text('Save to Playlist'), findsOneWidget);
  });
}

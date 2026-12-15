import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/shorts/widgets/community_shorts_grid.dart';
import 'package:mobile/features/shorts/widgets/my_creations_grid.dart';

ThemeData _testTheme() {
  return ThemeData(
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
    extensions: const [AppTokens.light],
  );
}

void main() {
  final sampleShorts = List.generate(
    6,
    (i) => Short(
      id: 's-$i',
      title: 'Short $i',
      videoUrl: 'https://example.com/$i.mp4',
      channelId: 'ch-1',
      channelTitle: 'CFC',
      channelAvatarUrl: '',
      thumbnailUrl: '',
      publishedAt: DateTime(2026, 1, 1),
      durationSeconds: 30,
    ),
  );

  final sampleCreations = List.generate(
    4,
    (i) => LocalShortItem(
      id: 'l-$i',
      sourceVideoId: 'v-$i',
      sourceVideoTitle: 'Video $i',
      title: 'Creation $i',
      creatorName: 'User',
      creatorEmail: 'u@example.com',
      clipStartTime: 0,
      clipEndTime: 30,
      duration: 30,
      createdAt: DateTime(2026, 1, 1),
    ),
  );

  testWidgets('CommunityShortsGrid shows 2 shorts per row on mobile (360dp)',
      (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final controller = ScrollController();
    addTearDown(controller.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: CommunityShortsGrid(
            allShorts: sampleShorts,
            filteredShorts: sampleShorts,
            scrollController: controller,
            onRefresh: () async {},
            isLoadingMore: false,
            onShortTap: (_) {},
          ),
        ),
      ),
    );

    final grid = tester.widget<SliverGrid>(find.byType(SliverGrid));
    final delegate =
        grid.gridDelegate as SliverGridDelegateWithFixedCrossAxisCount;
    expect(delegate.crossAxisCount, 2);
    expect(delegate.childAspectRatio, 9 / 16);
  });

  testWidgets('CommunityShortsGrid scales to 3 columns on medium (600dp)',
      (tester) async {
    tester.view.physicalSize = const Size(600, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final controller = ScrollController();
    addTearDown(controller.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: CommunityShortsGrid(
            allShorts: sampleShorts,
            filteredShorts: sampleShorts,
            scrollController: controller,
            onRefresh: () async {},
            isLoadingMore: false,
            onShortTap: (_) {},
          ),
        ),
      ),
    );

    final grid = tester.widget<SliverGrid>(find.byType(SliverGrid));
    final delegate =
        grid.gridDelegate as SliverGridDelegateWithFixedCrossAxisCount;
    expect(delegate.crossAxisCount, 3);
  });

  testWidgets('MyCreationsGrid shows 2 shorts per row on mobile (360dp)',
      (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: MyCreationsGrid(
            items: sampleCreations,
            onRefresh: () async {},
            onShortTap: (_) {},
            onDeleteTap: (_) {},
            showHeader: false,
          ),
        ),
      ),
    );

    final grid = tester.widget<SliverGrid>(find.byType(SliverGrid));
    final delegate =
        grid.gridDelegate as SliverGridDelegateWithFixedCrossAxisCount;
    expect(delegate.crossAxisCount, 2);
    expect(delegate.childAspectRatio, 9 / 16);
  });

  testWidgets(
      'MyCreationsGrid renders 3-status cards cleanly without progress bars at 320/600/840/1400',
      (tester) async {
    final threeStatusItems = [
      LocalShortItem(
        id: 'sub-1',
        sourceVideoId: 'v-1',
        sourceVideoTitle: 'Sermon 1',
        title: 'Submitted Clip',
        creatorName: 'User',
        creatorEmail: 'u@example.com',
        clipStartTime: 0,
        clipEndTime: 30,
        duration: 30,
        status: ShortCreationStatus.submitted,
        createdAt: DateTime(2026, 1, 3),
      ),
      LocalShortItem(
        id: 'pub-1',
        sourceVideoId: 'v-2',
        sourceVideoTitle: 'Sermon 2',
        title: 'Published Clip',
        creatorName: 'User',
        creatorEmail: 'u@example.com',
        clipStartTime: 0,
        clipEndTime: 45,
        duration: 45,
        status: ShortCreationStatus.published,
        youtubeVideoId: 'ytShortId99',
        createdAt: DateTime(2026, 1, 2),
      ),
      LocalShortItem(
        id: 'fail-1',
        sourceVideoId: 'v-3',
        sourceVideoTitle: 'Sermon 3',
        title: 'Failed Clip',
        creatorName: 'User',
        creatorEmail: 'u@example.com',
        clipStartTime: 0,
        clipEndTime: 60,
        duration: 60,
        status: ShortCreationStatus.failed,
        errorMessage: 'Network error',
        createdAt: DateTime(2026, 1, 1),
      ),
    ];

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      tester.view.physicalSize = Size(width, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: MyCreationsGrid(
              items: threeStatusItems,
              onRefresh: () async {},
              onShortTap: (_) {},
              onDeleteTap: (_) {},
              onBackToShorts: () {},
              showHeader: true,
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('3 Contributions'), findsOneWidget);
      expect(find.text('Back to Shorts'), findsOneWidget);
      expect(find.text('Submitted'), findsOneWidget);
      expect(find.text('Published'), findsOneWidget);
      expect(find.text('Failed'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsNothing);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      // Only 1 Published card gets center play icon; Submitted gets clock, Failed gets error
      expect(find.byIcon(Icons.play_circle_fill), findsOneWidget);
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });
}

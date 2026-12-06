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
            filterChannels: const [],
            selectedChannelIds: const {},
            onChannelFilterTap: () {},
            favouriteOnly: false,
            onFavouriteOnlyChanged: (_) {},
            showFilterBar: false,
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
            filterChannels: const [],
            selectedChannelIds: const {},
            onChannelFilterTap: () {},
            favouriteOnly: false,
            onFavouriteOnlyChanged: (_) {},
            showFilterBar: false,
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
}

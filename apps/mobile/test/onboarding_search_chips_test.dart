import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/features/search/models/video_search_models.dart';
import 'package:mobile/features/search/widgets/search_filter_bar.dart';

void main() {
  testWidgets('video, Shorts and Moments scopes remain usable at 320dp', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var videos = true;
    var shorts = false;
    var moments = false;
    final theme = ThemeData.dark();
    await tester.pumpWidget(
      MaterialApp(
        theme: theme,
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => SearchFilterBar(
              videosSelected: videos,
              shortsSelected: shorts,
              onToggleVideos: () => setState(() => videos = !videos),
              onToggleShorts: () => setState(() => shorts = !shorts),
              selectedSort: VideoSearchSort.relevance,
              momentsSelected: moments,
              onToggleMoments: () => setState(() => moments = !moments),
            ),
          ),
        ),
      ),
    );

    FilterChip chip(String label) => tester.widget<FilterChip>(
      find.widgetWithText(FilterChip, label),
    );
    expect(chip('Videos').selected, isTrue);
    expect(chip('Videos').selectedColor,
      theme.colorScheme.primaryContainer.withValues(alpha: .5));
    expect((chip('Videos').shape! as RoundedRectangleBorder).borderRadius,
      BorderRadius.circular(AppDimens.radiusPill));
    expect(find.text('All'), findsNothing);
    await tester.tap(find.text('Shorts'));
    await tester.pumpAndSettle();
    expect(chip('Shorts').selected, isTrue);
    expect(chip('Videos').selected, isTrue);

    await tester.ensureVisible(find.text('Moments'));
    await tester.tap(find.text('Moments'));
    await tester.pumpAndSettle();
    expect(chip('Moments').selected, isTrue);
    expect(chip('Shorts').selected, isTrue);
    expect(find.byTooltip('Sort video and short results'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}

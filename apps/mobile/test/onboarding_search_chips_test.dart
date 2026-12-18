import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/features/search/models/video_search_models.dart';
import 'package:mobile/features/search/widgets/search_filter_bar.dart';
import 'package:mobile/shared/ui/search_chip_button.dart';

void main() {
  testWidgets('video, Shorts and Moments scopes remain usable at 320dp', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var scope = VideoSearchFilter.videos;
    var moments = false;
    final theme = ThemeData.dark();
    await tester.pumpWidget(
      MaterialApp(
        theme: theme,
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => SearchFilterBar(
              selectedFilter: scope,
              selectedSort: VideoSearchSort.relevance,
              onSelectFilter: (filter) => setState(() {
                scope = filter;
                moments = false;
              }),
              onSelectSort: (_) {},
              momentsSelected: moments,
              onToggleMoments: () => setState(() => moments = !moments),
            ),
          ),
        ),
      ),
    );

    SearchChipButton chip(String label) => tester.widget<SearchChipButton>(
      find.widgetWithText(SearchChipButton, label),
    );
    final videoText = find.text('Videos');
    final videoSurface = tester.widget<Material>(
      find.ancestor(of: videoText, matching: find.byType(Material)).first,
    );
    expect(chip('Videos').selected, isTrue);
    expect(videoSurface.color, theme.colorScheme.primary);
    expect(
      (videoSurface.shape! as RoundedRectangleBorder).borderRadius,
      BorderRadius.circular(AppDimens.radiusPill),
    );
    await tester.tap(find.text('Shorts'));
    await tester.pumpAndSettle();
    expect(chip('Shorts').selected, isTrue);
    expect(chip('Videos').selected, isFalse);

    await tester.ensureVisible(find.text('Moments'));
    await tester.tap(find.text('Moments'));
    await tester.pumpAndSettle();
    expect(chip('Moments').selected, isTrue);
    expect(chip('Shorts').selected, isFalse);
    expect(find.byIcon(Icons.graphic_eq_rounded), findsOneWidget);
    expect(find.byTooltip('Sort results'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}

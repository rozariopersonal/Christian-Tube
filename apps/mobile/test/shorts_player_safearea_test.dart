import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/shorts/widgets/fullscreen_shorts_player.dart';
import 'package:mobile/features/shorts/widgets/short_bottom_details.dart';

ThemeData _testTheme() {
  return ThemeData(
    brightness: Brightness.dark,
    colorScheme: ColorScheme.fromSeed(
      seedColor: AppTokens.dark.accent,
      brightness: Brightness.dark,
    ),
    extensions: const [AppTokens.dark],
  );
}

void main() {
  final sampleShort = Short(
    id: 'short-1',
    title: 'Moses desire!',
    videoUrl: 'https://example.com/short.mp4',
    channelId: 'ch-1',
    channelTitle: 'CFC Messages',
    channelAvatarUrl: '',
    thumbnailUrl: '',
    publishedAt: DateTime(2026, 1, 1),
    durationSeconds: 90,
  );

  final sampleLocalItem = LocalShortItem(
    id: 'local-1',
    sourceVideoId: 'vid-1',
    sourceVideoTitle: 'Moses desire!',
    title: 'Moses desire!',
    creatorName: 'CFC Messages',
    creatorEmail: 'test@example.com',
    clipStartTime: 0,
    clipEndTime: 30,
    duration: 30,
    status: ShortCreationStatus.downloading,
    createdAt: DateTime(2026, 1, 1),
  );

  testWidgets('ShortBottomDetails includes bottom SafeArea padding',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: MediaQuery(
          data: const MediaQueryData(padding: EdgeInsets.only(bottom: 24)),
          child: Scaffold(
            body: ShortBottomDetails(
              short: sampleShort,
              areControlsVisible: true,
              isScrubbing: false,
              currentPosition: 10,
              totalDuration: 90,
              onStopAllPlatformShorts: () {},
              onPushRoute: (_) {},
              onShowDetailsSheet: () {},
              onPanStart: (_) {},
              onPanUpdate: (_) {},
              onPanEnd: (_) {},
            ),
          ),
        ),
      ),
    );

    final container = tester.widget<Container>(
      find.descendant(
        of: find.byType(ShortBottomDetails),
        matching: find.byWidgetPredicate(
          (w) =>
              w is Container &&
              w.padding ==
                  const EdgeInsets.only(
                    left: 16,
                    right: 16,
                    bottom: 40,
                    top: 40,
                  ),
        ),
      ),
    );
    expect(container, isNotNull);
  });

  testWidgets(
      'FullscreenShortsPlayer renders top status-bar scrim when top padding > 0',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: MediaQuery(
          data: const MediaQueryData(
            padding: EdgeInsets.only(top: 28, bottom: 24),
          ),
          child: Scaffold(
            body: FullscreenShortsPlayer(
              localItems: [sampleLocalItem],
              initialIndex: 0,
              onClose: () {},
              isVisible: false,
            ),
          ),
        ),
      ),
    );

    expect(
      find.byWidgetPredicate(
        (w) =>
            w is Positioned &&
            w.top == 0 &&
            w.left == 0 &&
            w.right == 0 &&
            w.height == 28,
      ),
      findsOneWidget,
    );
    await tester.pump(const Duration(seconds: 4));
  });
}

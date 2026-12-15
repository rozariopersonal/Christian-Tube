import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/shorts/services/shorts_dialog_service.dart';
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
    status: ShortCreationStatus.submitted,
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
      'FullscreenShortsPlayer insets player below top status bar without clipping',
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

    expect(tester.getTopLeft(find.byType(PageView)).dy, 28.0);
    await tester.pump(const Duration(seconds: 4));
  });

  testWidgets(
      'ShortBottomDetails and details sheet do not display Clipped by creator metadata',
      (tester) async {
    final contributedShort = Short(
      id: 'short-contrib-1',
      title: 'Walk in Love',
      videoUrl: 'https://www.youtube.com/shorts/short-contrib-1',
      channelId: 'ch-1',
      channelTitle: 'CFC Messages',
      channelAvatarUrl: '',
      thumbnailUrl: '',
      publishedAt: DateTime(2026, 1, 1),
      durationSeconds: 45,
      creatorName: 'Brother John',
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: Builder(
            builder: (context) => Column(
              children: [
                Expanded(
                  child: ShortBottomDetails(
                    short: contributedShort,
                    areControlsVisible: true,
                    isScrubbing: false,
                    currentPosition: 5,
                    totalDuration: 45,
                    onStopAllPlatformShorts: () {},
                    onPushRoute: (_) {},
                    onShowDetailsSheet: () =>
                        ShortsDialogService.showShortDetailsSheet(
                      context,
                      contributedShort,
                      () {},
                    ),
                    onPanStart: (_) {},
                    onPanUpdate: (_) {},
                    onPanEnd: (_) {},
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.textContaining('Clipped by'), findsNothing);
    expect(find.textContaining('Brother John'), findsNothing);

    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Clipped by'), findsNothing);
    expect(find.textContaining('Brother John'), findsNothing);
  });
}

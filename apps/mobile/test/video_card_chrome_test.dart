import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:mobile/core/models/video.dart';
import 'package:mobile/shared/ui/channel_avatar.dart';
import 'package:mobile/shared/ui/media_card_title.dart';
import 'package:mobile/shared/ui/recommendation_video_card.dart';
import 'package:mobile/shared/ui/search_video_card.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:mobile/shared/ui/video_card_chrome.dart';

Video video({bool live = false, String duration = '10:00'}) => Video(
  id: 'chrome-test',
  title: List.filled(12, 'عنوان طويل جدًا بدون اختصار').join(' '),
  thumbnailUrl: 'https://example.invalid/test.png',
  channelId: 'channel-test',
  channelTitle: List.filled(10, 'اسم القناة').join(' '),
  publishedAt: DateTime.utc(2026),
  duration: duration,
  isLive: live,
);

Widget host(Widget child) => MaterialApp(
  home: Scaffold(
    body: Directionality(
      textDirection: TextDirection.rtl,
      child: MediaQuery(
        data: const MediaQueryData(
          size: Size(320, 640),
          textScaler: TextScaler.linear(2),
        ),
        child: Align(
          alignment: Alignment.topCenter,
          child: SizedBox(width: 320, child: child),
        ),
      ),
    ),
  ),
);

void main() {
  testWidgets('keeps card variants readable and tappable at 320dp in RTL', (
    tester,
  ) async {
    int taps = 0;
    int longPresses = 0;
    final item = video(live: true);
    final cards = [
      VideoCard(video: item, onTap: () => taps++),
      VideoGridCard(video: item, onTap: () => taps++),
      SearchVideoCard(
        video: item,
        isSelectionMode: true,
        onTap: () => taps++,
        onLongPress: () => longPresses++,
      ),
      RecommendationVideoCard(video: item, onTap: () => taps++),
    ];
    for (final card in cards) {
      await tester.pumpWidget(host(card));
      final title = tester.widget<Text>(
        find.descendant(
          of: find.byType(MediaCardTitle),
          matching: find.byType(Text),
        ),
      );
      expect(title.maxLines, 2);
      expect(title.overflow, TextOverflow.ellipsis);
      expect(find.text('LIVE'), findsOneWidget);
      expect(find.text('10:00'), findsNothing);
      await tester.tap(find.byType(MediaCardTitle));
      await tester.pump();
      expect(tester.takeException(), isNull);
    }
    expect(taps, cards.length);

    await tester.pumpWidget(host(cards[2]));
    await tester.longPress(find.byType(MediaCardTitle));
    expect(longPresses, 1);
  });

  testWidgets('positions duration at bottom-end and hides zero duration', (
    tester,
  ) async {
    Widget thumbnail(Video item) => host(
      AspectRatio(
        aspectRatio: 16 / 9,
        child: Stack(children: [VideoThumbnailLabel(video: item)]),
      ),
    );

    await tester.pumpWidget(thumbnail(video(duration: ' 10:00 ')));
    expect(find.text('10:00'), findsOneWidget);
    final bounds = tester.getRect(find.byType(AspectRatio));
    expect(
      tester.getTopLeft(find.text('10:00')).dx,
      lessThan(bounds.center.dx),
    );
    await tester.pumpWidget(thumbnail(video(duration: ' 0:00 ')));
    expect(find.text('0:00'), findsNothing);
  });

  testWidgets('shows an initial for missing avatars and icon for blank names', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(const ChannelAvatar(channelTitle: '  தமிழ்', avatarUrl: ' ')),
    );
    expect(find.text('த'), findsOneWidget);
    await tester.pumpWidget(host(const ChannelAvatar(channelTitle: ' ')));
    expect(find.byIcon(Icons.tv_rounded), findsOneWidget);
  });
}

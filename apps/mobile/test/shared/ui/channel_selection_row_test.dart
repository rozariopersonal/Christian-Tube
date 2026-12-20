import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/channel_directory.dart';
import 'package:mobile/shared/ui/channel_selection_row.dart';

void main() {
  const channel = Channel(
    id: 'a',
    title: 'A long fellowship channel name for testing selection',
    avatarUrl: '',
    videoCount: 12,
    languages: ['ta', 'en'],
  );

  test('language groups assign multilingual channels once in preferred order', () {
    const unknown = Channel(id: 'b', title: 'Unknown', avatarUrl: '');
    final groups = groupChannelsByLanguage(
      [channel, channel, unknown],
      preferredLanguages: ['en', 'ta'],
    );
    expect(groups.map((group) => group.label), ['English', 'Other languages']);
    expect(groups.map((group) => group.channels.length), [1, 1]);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [AppTokens.light, AppTokens.dark]) {
      testWidgets('inline selection at $width dark=${tokens.isDark}', (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(width, 900);
        addTearDown(tester.view.resetDevicePixelRatio);
        addTearDown(tester.view.resetPhysicalSize);
        var follows = 0;
        var favourites = 0;
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          home: MediaQuery(
            data: MediaQueryData(size: Size(width, 900), textScaler: const TextScaler.linear(2)),
            child: Scaffold(body: SingleChildScrollView(child: ChannelSelectionRow(
              channel: channel,
              following: true,
              favourite: true,
              onFollow: () => follows++,
              onFavourite: () => favourites++,
            ))),
          ),
        ));
        expect(tester.takeException(), isNull);
        expect(tester.widget<Text>(find.text(channel.title)).maxLines, 2);
        expect(find.byType(ChannelFollowingBadge), findsOneWidget);
        await tester.tap(find.byTooltip('Favourite'));
        await tester.tap(find.byTooltip('Follow'));
        expect([follows, favourites], [1, 1]);
      });
    }
  }
}

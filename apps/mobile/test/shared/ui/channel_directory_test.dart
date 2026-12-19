import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_channels_card.dart';
import 'package:mobile/shared/ui/channel_directory.dart';
import 'package:mobile/shared/ui/channel_selection_row.dart';

Channel item(String id, String name, int count, List<String>? languages,
        {String? legacy}) =>
    Channel(
        id: id,
        title: name,
        avatarUrl: '',
        videoCount: count,
        languages: languages,
        language: legacy);

void main() {
  test('preferred languages group channels without favourite ordering', () {
    final high = item('b', 'Beta', 20, ['ta']);
    final tie = item('a', 'Alpha', 20, ['en', 'ta-IN']);
    final legacy = item('c', 'Legacy', 10, null, legacy: 'Tamil');
    final unclassified = item('d', 'Cleared', 50, [], legacy: 'ta');
    final other = item('e', 'Other', 18, ['en']);
    final favourite = item('f', 'Favourite One', 1, ['ta']);
    final second = item('g', 'Favourite Two', 2, ['en']);
    final channels = [
      high,
      favourite,
      tie,
      legacy,
      unclassified,
      other,
      high,
      second
    ];
    final groups = groupChannelDirectory(
      channels,
      preferredLanguages: ['Tamil'],
    );
    expect(groups.map((g) => g.label), ['Recommended', 'Other channels']);
    expect(groups.map((g) => g.channels.map((c) => c.id).toList()).toList(), [
      ['a', 'b', 'c', 'f'],
      ['d', 'e', 'g']
    ]);
    final searched = groupChannelDirectory(
      channels,
      preferredLanguages: ['ta'],
      search: 'தமிழ்',
    );
    expect(searched.map((g) => g.channels.map((c) => c.id).toList()).toList(), [
      ['a', 'b', 'c', 'f']
    ]);
    expect(
        groupChannelDirectory(channels, preferredLanguages: ['all', 'ta'])
            .single
            .label,
        'Other channels');
  });

  test(
      'wire array round trips and explicit empty does not read the scalar fallback',
      () {
    final model = Channel.fromJson({
      'id': '1',
      'title': 'Channel',
      'language': 'ta',
      'languages': <String>[]
    });
    expect(model.languageCodes, isEmpty);
    expect(model.toJson()['languages'], isEmpty);
    final legacy =
        Channel.fromJson({'id': '1', 'title': 'Channel', 'language': 'ta'});
    expect(legacy.languageCodes, ['ta']);
    expect(legacy.toJson().containsKey('languages'), false);
    expect(legacy.copyWith(languages: ['en']).languageCodes, ['en']);
  });

  testWidgets(
      'browse at large text shows count, native languages and independent actions',
      (tester) async {
    tester.view.physicalSize = const Size(320, 760);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final channel = item(
        'long',
        'A very long Christian channel name for two lines',
        1,
        ['ta', 'en', 'hi']);
    var opens = 0;
    var follows = 0;
    var favourites = 0;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: SingleChildScrollView(
            child: ChannelDirectoryRow(
              channel: channel,
              mode: ChannelRowMode.browse,
              onTap: () => opens++,
              onFollow: () => follows++,
              onFavourite: () => favourites++,
            ),
          ),
        ),
      ),
    ));
    expect(tester.takeException(), isNull);
    expect(tester.widget<Text>(find.text(channel.title)).maxLines, 2);
    expect(find.text('1 video'), findsOneWidget);
    final dividerFinder = find.byType(Divider);
    final divider = tester.widget<Divider>(dividerFinder);
    final row = find.byType(ChannelDirectoryRow);
    expect(divider.indent ?? 0, 0);
    expect(tester.getSize(dividerFinder).width, tester.getSize(row).width);
    final border = tester.element(row).tokens.surfaceBorder;
    expect(divider.color!.a, lessThan(border.a));
    expect(tester.getSize(find.widgetWithText(TextButton, 'Favourite')).height,
        greaterThanOrEqualTo(48));
    expect(find.text('தமிழ்'), findsOneWidget);
    expect(find.text('हिन्दी'), findsOneWidget);
    await tester.tap(find.text('Favourite'));
    await tester.tap(find.text('Follow'));
    await tester.tap(find.text(channel.title));
    expect([opens, follows, favourites], [1, 1, 1]);
  });

  testWidgets('onboarding cards keep favorite independent of selection',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final alpha = item('a', 'Alpha', 5, ['ta']);
    final beta = item('b', 'Beta', 10, ['en']);
    var bulkTaps = 0;
    final selected = <String>{};
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: StatefulBuilder(
          builder: (context, update) => SingleChildScrollView(
            child: OnboardingChannelsCard(
              channels: [alpha, beta],
              selectedChannelIds: selected,
              languageNames: 'Tamil',
              isLoading: false,
              preferredLanguages: const ['ta'],
              account: 'directory@example.test',
              bulkChannelIds: const {'a'},
              onToggleChannel: (id) => update(() => selected.add(id)),
              onToggleAll: () => bulkTaps++,
            ),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.byType(ChannelSelectionRow), findsNWidgets(2));
    expect(
        find.widgetWithText(ChannelDirectoryHeading, 'தமிழ்'), findsOneWidget);
    expect(find.widgetWithText(ChannelDirectoryHeading, 'English'),
        findsOneWidget);
    expect(find.byType(PopupMenuButton), findsNothing);
    await tester.tap(find.byTooltip('Favourite').first);
    await tester.pumpAndSettle();
    expect(selected, isEmpty);
    expect(ChannelDirectoryFavourite.instance.ids('directory@example.test'),
        {'a'});
    final prefs = await SharedPreferences.getInstance();
    expect(
      prefs.getStringList(
          'channel_directory_favourites_account_directory@example.test'),
      ['a'],
    );
    expect(ChannelDirectoryFavourite.instance.ids(null), isEmpty);
    await tester.tap(find.text('Beta'));
    expect(find.text('Follow all'), findsNothing);
    expect(selected, {'b'});
    expect(bulkTaps, 0);
  });
}

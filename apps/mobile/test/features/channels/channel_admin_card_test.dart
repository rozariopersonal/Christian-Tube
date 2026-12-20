import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/channels/widgets/channel_admin_card.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/shared/ui/channel_admin_actions.dart';
import 'package:mobile/shared/ui/channel_directory_filters.dart';

void main() {
  const channels = [
    Channel(id: 'a', title: 'Alpha', avatarUrl: '', isSubscribed: true),
    Channel(id: 'b', title: 'Beta', avatarUrl: '', isActive: false),
  ];

  test('filters independently and preserves input order', () {
    List<Channel> filtered(ChannelDirectoryStatus? status, Set<String> favourites) =>
        filterChannelDirectory(channels, status: status, language: null, favourites: favourites);
    expect(filtered(ChannelDirectoryStatus.favourites, {'b'}), [channels[1]]);
    expect(filtered(ChannelDirectoryStatus.following, {}), [channels[0]]);
    expect(filtered(ChannelDirectoryStatus.suspended, {}), [channels[1]]);
    expect(filtered(null, {}), channels);
    expect(filtered(ChannelDirectoryStatus.favourites, {}), isEmpty);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [AppTokens.light, AppTokens.dark]) {
      testWidgets('filters and actions fit at $width dark=${tokens.isDark}',
          (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(width, 900);
        addTearDown(tester.view.reset);
        ChannelDirectoryStatus? selected = ChannelDirectoryStatus.following;
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(
            brightness: tokens.isDark ? Brightness.dark : Brightness.light,
            extensions: [tokens],
          ),
          home: Scaffold(body: StatefulBuilder(builder: (context, update) {
            return SingleChildScrollView(
                child: Column(children: [
              ChannelDirectoryFilters(
                  status: selected,
                  language: null,
                  isAdmin: true,
                  onLanguageChanged: (_) {},
                  onStatusChanged: (value) {
                    update(() => selected = value);
                  }),
              ChannelAdminCard(
                channel: channels[0].copyWith(
                    title:
                        'A long channel name that needs room to wrap across lines'),
                favorite: false,
                onTap: () {},
                onFavorite: () {},
                onFollow: () {},
                onToggleActive: () {},
                onRemove: () {},
              ),
            ]));
          })),
        ));
        expect(
            tester
                .widget<AppChoiceChip>(
                    find.widgetWithText(AppChoiceChip, 'Following'))
                .selected,
            isTrue);
        await tester.tap(find.widgetWithText(AppChoiceChip, 'Favourites'));
        await tester.pumpAndSettle();
        expect(selected, ChannelDirectoryStatus.favourites);
        await tester.tap(find.widgetWithText(AppChoiceChip, 'Favourites'));
        await tester.pumpAndSettle();
        expect(selected, isNull);
        expect(find.text('All'), findsNothing);
        final menu = find.byTooltip('Channel options');
        expect(
            tester.getCenter(menu).dy,
            greaterThan(tester
                .getCenter(find.text(
                    'A long channel name that needs room to wrap across lines'))
                .dy));
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('actions stay on card while tapping content pushes a page',
      (tester) async {
    var favorites = 0;
    var follows = 0;
    var restores = 0;
    var removes = 0;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: [AppTokens.light]),
      home: Builder(
          builder: (context) => Scaffold(
                body: ChannelAdminCard(
                  channel: channels[1],
                  favorite: false,
                  onFavorite: () => favorites++,
                  onFollow: () => follows++,
                  onToggleActive: () => restores++,
                  onRemove: () => removes++,
                  onTap: () =>
                      Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => const Scaffold(body: Text('Channel page')),
                  )),
                ),
              )),
    ));
    await tester.tap(find.text('Favorite'));
    await tester.tap(find.text('Follow'));
    await tester.tap(find.byTooltip('Channel options'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Restore'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Channel options'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    expect([favorites, follows, restores, removes], [1, 1, 1, 1]);
    expect(find.text('Channel page'), findsNothing);
    await tester.tap(find.text('Beta'));
    await tester.pumpAndSettle();
    expect(find.text('Channel page'), findsOneWidget);
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await tester.pumpAndSettle();
    expect(find.text('Beta'), findsOneWidget);
  });

  testWidgets(
      'favorite keeps its label and distinguishes selection with the heart',
      (tester) async {
    Future<void> mount(bool favorite) async {
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(extensions: [AppTokens.light]),
        home: Scaffold(
            body: ChannelAdminCard(
          channel: channels[0],
          favorite: favorite,
          onTap: () {},
          onFavorite: () {},
          onFollow: () {},
          onToggleActive: () {},
          onRemove: () {},
        )),
      ));
    }

    await mount(false);
    expect(find.text('Favorite'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border), findsOneWidget);
    await mount(true);
    expect(find.text('Favorite'), findsOneWidget);
    expect(find.text('Favorited'), findsNothing);
    expect(find.byIcon(Icons.favorite), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border), findsNothing);
  });

  testWidgets('suspended badge sits beside video count with error colors',
      (tester) async {
    final scheme = ThemeData.dark().colorScheme;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(colorScheme: scheme, extensions: [AppTokens.dark]),
      home: Scaffold(
          body: ChannelAdminCard(
        channel: channels[1],
        favorite: false,
        onTap: () {},
        onFavorite: () {},
        onFollow: () {},
        onToggleActive: () {},
        onRemove: () {},
      )),
    ));
    final count = find.text('0 videos');
    final badge = find.text('Suspended');
    expect(tester.getCenter(badge).dy, closeTo(tester.getCenter(count).dy, 1));
    expect(
        tester.getRect(badge).left, greaterThan(tester.getRect(count).right));
    expect(tester.widget<Text>(badge).style?.color, scheme.onErrorContainer);
    final decoration = tester
        .widget<DecoratedBox>(
          find.ancestor(of: badge, matching: find.byType(DecoratedBox)).first,
        )
        .decoration as BoxDecoration;
    expect(decoration.color, scheme.errorContainer);
  });

  testWidgets('pending moderation disables menu', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: [AppTokens.dark]),
      home: Scaffold(
          body: ChannelAdminCard(
        channel: channels[0],
        favorite: true,
        pending: ChannelAdminAction.suspend,
        onTap: () {},
        onFavorite: () {},
        onFollow: () {},
        onToggleActive: () {},
        onRemove: () {},
      )),
    ));
    final menu = tester.widget<PopupMenuButton>(
        find.byWidgetPredicate((widget) => widget is PopupMenuButton));
    expect(menu.enabled, isFalse);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });
}

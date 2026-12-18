import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/channel_selection_indicator.dart';
import 'package:mobile/shared/ui/content_filter_bar.dart';
import 'package:mobile/shared/ui/content_filter_sheet.dart';
import 'package:mobile/shared/ui/hub_dashboard_card.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';
import 'package:mobile/shared/ui/search_chip_button.dart';

ThemeData _testTheme({bool dark = false}) {
  final tokens = dark ? AppTokens.dark : AppTokens.light;
  return ThemeData(
    brightness: dark ? Brightness.dark : Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: tokens.accent,
      brightness: dark ? Brightness.dark : Brightness.light,
    ),
    extensions: [tokens],
  );
}

void main() {
  group('rankFrequentChannels', () {
    const subscribed = [
      FilterChannelOption(id: 'c1', name: 'Alpha'),
      FilterChannelOption(id: 'c2', name: 'Beta'),
      FilterChannelOption(id: 'c3', name: 'Gamma'),
      FilterChannelOption(id: 'c4', name: 'Delta'),
    ];

    test('orders by descending frequency and preserves subscription ties', () {
      final top = rankFrequentChannels(subscribed, {'c3': 5, 'c1': 2, 'c4': 5});
      expect(top.map((c) => c.id), ['c3', 'c4', 'c1']);
    });

    test('falls back to first 3 subscribed on fresh install history', () {
      final top = rankFrequentChannels(subscribed, const {});
      expect(top.map((c) => c.id), ['c1', 'c2', 'c3']);
    });

    test('returns 0-2 items without placeholders when fewer subscribed', () {
      expect(rankFrequentChannels(const [], const {'c1': 3}), isEmpty);
      expect(
        rankFrequentChannels(subscribed.take(2).toList(), const {'c2': 4})
            .map((c) => c.id),
        ['c2', 'c1'],
      );
    });

    test('FilterChannelOption supports value equality and hashCode', () {
      const a = FilterChannelOption(id: 'c1', name: 'Alpha', avatarUrl: 'u1');
      const b = FilterChannelOption(id: 'c1', name: 'Alpha', avatarUrl: 'u1');
      const c = FilterChannelOption(id: 'c2', name: 'Beta', avatarUrl: 'u2');
      expect(a, equals(b));
      expect(a.hashCode, b.hashCode);
      expect(a, isNot(equals(c)));
    });
  });

  group('ContentFilterBar', () {
    const channels = [
      FilterChannelOption(id: 'c1', name: 'A Very Long Channel Name That Stays Intact'),
      FilterChannelOption(id: 'c2', name: 'Second Channel Name'),
      FilterChannelOption(id: 'c3', name: 'Third Channel Name'),
    ];

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width}dp', (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(dark: width == 600.0),
            home: Scaffold(
              body: ContentFilterBar(
                activeFilterCount: 2,
                onOpenFilters: () {},
                isAllSelected: false,
                onSelectAll: () {},
                quickChips: [
                  FilterQuickChip(
                    id: 'favourite',
                    label: 'Favourite',
                    icon: Icons.favorite_border_rounded,
                    selected: false,
                    onTap: () {},
                  ),
                ],
                frequentChannels: channels,
                selectedChannelIds: const {'c2'},
                onToggleChannel: (_) {},
              ),
            ),
          ),
        );

        expect(find.bySemanticsLabel('Filters'), findsOneWidget);
        expect(find.text('2'), findsOneWidget);
        expect(find.text('All'), findsOneWidget);
        expect(find.text('Favourite'), findsOneWidget);
        final chips = tester.widgetList<SearchChipButton>(
          find.descendant(of: find.byType(ContentFilterBar), matching: find.byType(SearchChipButton)),
        );
        expect(chips, isNotEmpty);
        expect(chips.every((chip) => chip.useOnboardingStyle), isTrue);
        expect(tester.getSize(find.text(channels.first.name)).width, greaterThan(140));
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('preserves horizontal scroll offset across chip rebuilds',
        (tester) async {
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      var selected = <String>{};
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: StatefulBuilder(
            builder: (context, setState) => Scaffold(
              body: ContentFilterBar(
                activeFilterCount: selected.length,
                onOpenFilters: () {},
                isAllSelected: selected.isEmpty,
                onSelectAll: () => setState(() => selected = {}),
                frequentChannels: channels,
                selectedChannelIds: selected,
                onToggleChannel: (id) {
                  setState(() {
                    selected = {...selected}..add(id);
                  });
                },
              ),
            ),
          ),
        ),
      );

      final scrollable = find.byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.right,
      );
      await tester.drag(scrollable, const Offset(-260, 0));
      await tester.pump();
      final offsetBefore =
          tester.state<ScrollableState>(scrollable).position.pixels;
      expect(offsetBefore, greaterThan(0));

      await tester.ensureVisible(find.text('Third Channel Name'));
      await tester.pump();
      final offsetAfterTap =
          tester.state<ScrollableState>(scrollable).position.pixels;
      await tester.tap(find.text('Third Channel Name'));
      await tester.pump();
      final offsetAfterRebuild =
          tester.state<ScrollableState>(scrollable).position.pixels;
      expect(offsetAfterRebuild, closeTo(offsetAfterTap, 0.5));
    });
  });

  group('ContentFilterSheet', () {
    const channels = [
      FilterChannelOption(id: 'c1', name: 'Grace Today'),
      FilterChannelOption(id: 'c2', name: 'Bible Minutes'),
      FilterChannelOption(id: 'c3', name: 'Hope in Christ'),
    ];

    testWidgets('stages edits and commits only on Apply', (tester) async {
      ContentFilterSheetResult? result;
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () async {
                  result = await ContentFilterSheet.show(
                    context,
                    itemNoun: 'Videos',
                    statusOptions: FilterStatusOption.videoAndShortDefaults,
                    channels: channels,
                    initialChannelIds: const {'c1'},
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      final chips = tester.widgetList<SearchChipButton>(
        find.descendant(
          of: find.byType(ContentFilterSheet),
          matching: find.byType(SearchChipButton),
        ),
      );
      expect(chips, isNotEmpty);
      expect(chips.every((chip) => chip.useOnboardingStyle), isTrue);

      final search = find.byType(PillSearchField);
      expect(search, findsOneWidget);
      expect(tester.widget<PillSearchField>(search).hintText, 'Search channels');
      expect(tester.getTopLeft(search).dy, lessThan(tester.getTopLeft(find.text('Watched')).dy));
      expect(find.text('Filters'), findsNothing);
      expect(find.text('Status'), findsNothing);
      expect(find.text('Explore channels'), findsNothing);
      expect(find.textContaining('Channels ('), findsNothing);

      final selectedRow = find.byKey(const ValueKey('filter-channel-c1'));
      final secondRow = find.byKey(const ValueKey('filter-channel-c2'));
      final selectionMark = find.descendant(
        of: secondRow,
        matching: find.byType(ChannelSelectionIndicator),
      );
      expect(tester.getSize(selectedRow).height, kMinInteractiveDimension);
      expect(tester.widget<Semantics>(selectedRow).properties.checked, isTrue);
      expect(tester.widget<Semantics>(secondRow).properties.checked, isFalse);
      expect(find.descendant(
        of: selectedRow,
        matching: find.byIcon(Icons.check_rounded),
      ), findsOneWidget);
      expect(find.byType(Checkbox), findsNothing);

      await tester.tap(find.text('Watched'));
      await tester.tap(selectionMark);
      await tester.pump();
      expect(tester.widget<ChannelSelectionIndicator>(selectionMark).selected, isTrue);
      expect(tester.widget<Semantics>(secondRow).properties.checked, isTrue);

      expect(find.text('Apply'), findsOneWidget);
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(result, isNotNull);
      expect(result!.status, 'watched');
      expect(result!.channelIds, {'c1', 'c2'});
      expect(tester.takeException(), isNull);
    });

    testWidgets('renders empty channel state cleanly when channels is empty list',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => ContentFilterSheet.show(
                  context,
                  itemNoun: 'Shorts',
                  statusOptions: FilterStatusOption.videoAndShortDefaults,
                  channels: const [],
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      expect(find.text('No followed channels yet.'), findsOneWidget);
      expect(find.text('Show all Shorts'), findsOneWidget);
    });

    testWidgets('omits channels section when channels is null and searches cleanly',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(dark: true),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => ContentFilterSheet.show(
                  context,
                  itemNoun: 'Series',
                  statusOptions: FilterStatusOption.audioDefaults,
                  channels: null,
                ),
                child: const Text('OpenAudio'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('OpenAudio'));
      await tester.pumpAndSettle();
      expect(find.text('Search channels'), findsNothing);
      expect(find.text('Downloaded'), findsOneWidget);
      expect(find.text('Show all Series'), findsOneWidget);
    });

    testWidgets('channel search shows empty state with Clear button',
        (tester) async {
      tester.view.physicalSize = const Size(600, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () => ContentFilterSheet.show(
                  context,
                  itemNoun: 'Shorts',
                  statusOptions: FilterStatusOption.videoAndShortDefaults,
                  channels: channels,
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Nonexistent');
      await tester.pumpAndSettle();

      expect(find.textContaining('No channels matching'), findsOneWidget);
      await tester.tap(find.text('Clear'));
      await tester.pumpAndSettle();
      expect(find.text('Grace Today'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'supports category selection, search clear icon, Reset, and Apply',
        (tester) async {
      ContentFilterSheetResult? result;
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () async {
                  result = await ContentFilterSheet.show(
                    context,
                    itemNoun: 'Series',
                    statusOptions: FilterStatusOption.audioDefaults,
                    categories: const ['All', 'Verse By Verse', 'Christian Living'],
                    initialCategory: 'All',
                    channels: channels,
                    initialChannelIds: const {'c1'},
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Verse By Verse'));
      await tester.tap(find.text('Downloaded'));
      // Toggle c1 off then back on, and type + clear search via suffix icon.
      await tester.tap(find.text('Grace Today'));
      await tester.tap(find.text('Grace Today'));
      await tester.enterText(find.byType(TextField), 'Hope');
      await tester.pump();
      await tester.tap(find.byTooltip('Clear search'));
      await tester.pump();

      expect(find.text('Apply'), findsOneWidget);

      await tester.tap(find.text('Reset'));
      await tester.pump();
      expect(find.text('Show all Series'), findsOneWidget);

      await tester.tap(find.text('Christian Living'));
      await tester.pump();
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(result?.category, 'Christian Living');
      expect(result?.status, 'all');
      expect(result?.channelIds, isEmpty);

    });
  });

  group('HubDashboardCard & HubCardGrid', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders without overflow at ${width}dp and triggers whole-card tap',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        var tapped = 0;
        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(dark: width == 840.0),
            home: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: HubCardGrid(
                  cards: [
                    HubDashboardCard(
                      icon: Icons.collections_bookmark_outlined,
                      title: 'Books',
                      kpiSubtitle: '42 Books · 3 In Progress',
                      highlightText: 'Very Long Book Title That Ellipsizes Properly',
                      statusBadge: '3 Active',
                      tags: const ['Offline & Reader'],
                      onTap: () => tapped++,
                    ),
                    HubDashboardCard(
                      icon: Icons.article_outlined,
                      title: 'Articles',
                      kpiSubtitle: '120 Articles',
                      highlightText: 'The Narrow Way',
                      tags: const ['Word for the Week'],
                      onTap: () {},
                    ),
                    HubDashboardCard(
                      icon: Icons.lyrics_outlined,
                      title: 'Songbook',
                      kpiSubtitle: '210 Songs',
                      highlightText: 'Songs of Faith',
                      tags: const ['Lyrics'],
                      onTap: () {},
                    ),
                  ],
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('42 Books · 3 In Progress'));
        expect(tapped, 1);
        expect(tester.takeException(), isNull);
      });
    }
  });
}

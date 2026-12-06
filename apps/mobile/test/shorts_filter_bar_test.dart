import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/shorts/widgets/shorts_filter_bar.dart';

ThemeData _theme({required bool dark}) {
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
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets(
      'ShortsFilterBar renders single-line chips without overflow at ${width}dp',
      (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(
          MaterialApp(
            theme: _theme(dark: width == 600.0),
            home: Scaffold(
              body: ShortsFilterBar(
                isMyCreationsSelected: false,
                myCreationsCount: 3,
                onMyCreationsTap: () {},
                favouriteOnly: false,
                onFavouriteOnlyChanged: (_) {},
                filterChannels: const [],
                selectedChannelIds: const {},
                onChannelFilterTap: () {},
                watchStatusFilter: 'all',
                onWatchStatusChanged: (_) {},
              ),
            ),
          ),
        );

        expect(find.text('My Creations'), findsOneWidget);
        expect(find.text('Favourite'), findsOneWidget);
        expect(find.text('Channels'), findsOneWidget);
        expect(find.text('Watched'), findsOneWidget);
        expect(find.text('Unwatched'), findsOneWidget);
        expect(find.text('In Progress'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('ShortsFilterBar invokes callbacks when chips are tapped',
      (tester) async {
    bool myCreationsTapped = false;
    bool? favouriteVal;
    bool channelsTapped = false;
    String? watchStatus;

    await tester.pumpWidget(
      MaterialApp(
        theme: _theme(dark: false),
        home: Scaffold(
          body: ShortsFilterBar(
            isMyCreationsSelected: false,
            myCreationsCount: 2,
            onMyCreationsTap: () => myCreationsTapped = true,
            favouriteOnly: false,
            onFavouriteOnlyChanged: (v) => favouriteVal = v,
            filterChannels: const [],
            selectedChannelIds: const {},
            onChannelFilterTap: () => channelsTapped = true,
            watchStatusFilter: 'all',
            onWatchStatusChanged: (s) => watchStatus = s,
          ),
        ),
      ),
    );

    await tester.tap(find.text('My Creations'));
    await tester.pump();
    expect(myCreationsTapped, isTrue);

    await tester.tap(find.text('Favourite'));
    await tester.pump();
    expect(favouriteVal, isTrue);

    await tester.tap(find.text('Channels'));
    await tester.pump();
    expect(channelsTapped, isTrue);

    await tester.tap(find.text('Watched'));
    await tester.pump();
    expect(watchStatus, 'watched');
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/shared/ui/channel_admin_actions.dart';

void main() {
  testWidgets('pills align, select and wrap with enlarged text',
      (tester) async {
    Future<void> mount(double width, double scale, bool selected,
        ChannelAdminAction? pending) async {
      await tester.pumpWidget(MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(scale)),
          child: Scaffold(
              body: Center(
                  child: SizedBox(
            width: width,
            child: ChannelAdminActions(
              channel: Channel(
                  id: 'c',
                  title: 'Community',
                  avatarUrl: '',
                  isSubscribed: selected),
              favourite: selected,
              onFavourite: () {},
              onFollow: () {},
              onToggleActive: () {},
              onRemove: () {},
              pending: pending,
            ),
          ))),
        ),
      ));
    }

    await mount(700, 1, true, null);
    final buttons = find.byType(TextButton);
    expect(buttons, findsNWidgets(4));
    final rects = List.generate(4, (i) => tester.getRect(buttons.at(i)));
    for (final rect in rects) {
      expect(rect.width, closeTo(rects.first.width, 1));
      expect(rect.height, closeTo(rects.first.height, 1));
      expect(rect.center.dy, closeTo(rects.first.center.dy, 1));
    }
    final selectedColor =
        Theme.of(tester.element(buttons.first)).colorScheme.primaryContainer;
    expect(
        tester
            .widget<TextButton>(buttons.first)
            .style!
            .backgroundColor!
            .resolve({}),
        selectedColor);
    expect(
        tester
            .widget<TextButton>(buttons.at(1))
            .style!
            .backgroundColor!
            .resolve({}),
        selectedColor);

    await mount(288, 2, false, ChannelAdminAction.suspend);
    expect(find.text('Follow'), findsOneWidget);
    expect(find.bySemanticsLabel('Suspending channel'), findsOneWidget);
    expect(tester.widget<TextButton>(buttons.at(2)).onPressed, isNull);
    expect(tester.widget<TextButton>(buttons.at(3)).onPressed, isNull);
    expect(tester.widget<TextButton>(buttons.first).onPressed, isNotNull);
    expect(tester.getCenter(buttons.at(2)).dy,
        greaterThan(tester.getCenter(buttons.first).dy));
    expect(tester.takeException(), isNull);
  });
}

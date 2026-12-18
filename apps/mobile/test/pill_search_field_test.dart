import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';

void main() {
  testWidgets('typing and clearing flow through the live-search callback', (
    tester,
  ) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    final changes = <String>[];
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PillSearchField(
            controller: controller,
            label: 'Search channels',
            hintText: 'Search by name',
            onChanged: changes.add,
          ),
        ),
      ),
    );
    expect(find.byTooltip('Search'), findsOneWidget);
    expect(find.byTooltip('Clear text'), findsNothing);
    await tester.enterText(find.byType(TextField), 'CFC');
    await tester.pump();
    await tester.tap(find.byTooltip('Clear text'));
    await tester.pump();
    expect(controller.text, isEmpty);
    expect(changes, ['CFC', '']);
    expect(find.byTooltip('Clear text'), findsNothing);
  });

  testWidgets(
    'explicit search uses the same callback from IME and the trailing icon',
    (tester) async {
      final controller = TextEditingController(text: 'Grace');
      addTearDown(controller.dispose);
      final submissions = <String>[];
      var clears = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PillSearchField(
              controller: controller,
              label: 'Search Bible',
              hintText: 'Search verses or references',
              onSubmitted: submissions.add,
              onClear: () => clears++,
              inlineSubmit: true,
            ),
          ),
        ),
      );
      await tester.tap(find.byTooltip('Clear text'));
      await tester.pump();
      expect(clears, 1);
      await tester.enterText(find.byType(TextField), 'John 3:16');
      expect(submissions, isEmpty);
      await tester.testTextInput.receiveAction(TextInputAction.search);
      expect(submissions, ['John 3:16']);
      await tester.tap(find.byTooltip('Search'));
      expect(submissions, ['John 3:16', 'John 3:16']);
    },
  );

  testWidgets('icon actions stay accessible on compact RTL with large text', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 700));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final focus = FocusNode();
    final controller = TextEditingController();
    addTearDown(focus.dispose);
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Padding(
                padding: const EdgeInsets.all(16),
                child: PillSearchField(
                  controller: controller,
                  focusNode: focus,
                  hintText: 'Search languages and scripts',
                ),
              ),
            ),
          ),
        ),
      ),
    );
    final search = find.byTooltip('Search');
    await tester.tap(search);
    await tester.pump();
    expect(focus.hasFocus, isTrue);
    await tester.enterText(find.byType(TextField), 'தமிழ்');
    await tester.pump();
    final clear = find.byTooltip('Clear text');
    expect(tester.getSize(search), const Size(48, 48));
    expect(tester.getSize(clear), const Size(48, 48));
    expect(tester.getTopLeft(search).dx, lessThan(tester.getTopLeft(clear).dx));
    expect(tester.takeException(), isNull);
  });
  for (final (width, scale) in [(390.0, 1.0), (320.0, 2.0)]) {
    testWidgets('filled search insets are even at ${width}dp and ${scale}x', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(Size(width, 700));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final controller = TextEditingController(text: 'faith');
      final focus = FocusNode();
      addTearDown(controller.dispose);
      addTearDown(focus.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(scale)),
            child: Scaffold(
              body: Padding(
                padding: const EdgeInsets.all(16),
                child: PillSearchField(
                  controller: controller,
                  focusNode: focus,
                  inlineSubmit: true,
                  hintText: 'Search Bible',
                ),
              ),
            ),
          ),
        ),
      );
      final shell = find.descendant(
        of: find.byType(PillSearchField),
        matching: find.byWidgetPredicate(
          (widget) => widget is Container &&
              widget.decoration is BoxDecoration,
        ),
      );
      final action = find.byKey(const ValueKey('inline-search-submit'));
      void expectEven(double inset) {
        final frame = tester.getRect(shell);
        final button = tester.getRect(action);
        expect(button.size, const Size(48, 48));
        expect(button.top - frame.top, closeTo(inset, 0.01));
        expect(frame.right - button.right, closeTo(inset, 0.01));
        expect(frame.bottom - button.bottom, closeTo(inset, 0.01));
      }

      expectEven(5);
      focus.requestFocus();
      await tester.pump();
      expectEven(6);
      expect(tester.takeException(), isNull);
    });
  }

}

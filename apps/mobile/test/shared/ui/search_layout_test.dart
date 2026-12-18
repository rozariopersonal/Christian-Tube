import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';
import 'package:mobile/shared/ui/search_layout.dart';

void main() {
  const fieldKey = ValueKey('search field');
  const chipsKey = ValueKey('search chips');
  const resultsKey = ValueKey('search results');

  Future<void> mount(
    WidgetTester tester, {
    required ValueNotifier<bool> docked,
    required TextEditingController text,
    required FocusNode focus,
    required ScrollController scroll,
    bool reduceMotion = false,
    double keyboardHeight = 0,
    double textScale = 1,
  }) async {
    tester.view.physicalSize = const Size(320, 600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: MediaQuery(
        data: MediaQueryData(
          size: const Size(320, 600),
          viewInsets: EdgeInsets.only(bottom: keyboardHeight),
          disableAnimations: reduceMotion,
          textScaler: TextScaler.linear(textScale),
        ),
        child: Scaffold(
          body: ValueListenableBuilder<bool>(
            valueListenable: docked,
            builder: (context, expanded, _) => SearchLayout(
              docked: expanded,
              keyboardVisible: keyboardHeight > 0,
              field: PillSearchField(
                key: fieldKey,
                controller: text,
                focusNode: focus,
                onSubmitted: (_) => docked.value = true,
                onClear: () {
                  text.clear();
                  docked.value = false;
                },
                hintText: 'Search verses or videos',
              ),
              controls: const Wrap(
                key: chipsKey,
                spacing: 8,
                children: [
                  Chip(label: Text('Videos')),
                  Chip(label: Text('Shorts')),
                  Chip(label: Text('Moments')),
                ],
              ),
              body: ListView.builder(
                key: resultsKey,
                controller: scroll,
                itemCount: 50,
                itemExtent: 36,
                itemBuilder: (_, index) => Text('Item $index'),
              ),
            ),
          ),
        ),
      ),
    ));
  }

  Future<void> exercise(
    WidgetTester tester, {
    required Future<void> Function(
      ValueNotifier<bool>,
      TextEditingController,
      FocusNode,
      ScrollController,
    ) test,
  }) async {
    final docked = ValueNotifier<bool>(false);
    final text = TextEditingController();
    final focus = FocusNode();
    final scroll = ScrollController();
    try {
      await test(docked, text, focus, scroll);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      docked.dispose();
      text.dispose();
      focus.dispose();
      scroll.dispose();
    }
  }

  testWidgets('submit moves the same input and grows the existing body',
      (tester) async {
    await exercise(tester, test: (docked, text, focus, scroll) async {
      await mount(
        tester,
        docked: docked,
        text: text,
        focus: focus,
        scroll: scroll,
      );
      final field = find.byKey(fieldKey);
      final chips = find.byKey(chipsKey);
      final results = find.byKey(resultsKey);
      final input = find.byType(TextField);
      final initialY = tester.getTopLeft(field).dy;
      final initialResultsHeight = tester.getSize(results).height;
      expect(initialY, greaterThan(160));
      expect(
        tester.getTopLeft(chips).dy,
        greaterThan(tester.getBottomLeft(field).dy),
      );
      expect(focus.hasFocus, isFalse);
      final fieldElement = tester.element(input);

      await tester.enterText(input, 'hope');
      await tester.pump();
      expect(tester.getTopLeft(field).dy, initialY);
      scroll.jumpTo(72);
      await tester.pump();
      await tester.tap(find.byTooltip('Search'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 120));

      final halfway = tester.getTopLeft(field).dy;
      expect(halfway, greaterThan(12));
      expect(halfway, lessThan(initialY));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(field).dy, 12);
      expect(tester.getSize(results).height, greaterThan(initialResultsHeight));
      expect(tester.element(input), same(fieldElement));
      expect(text.text, 'hope');
      expect(scroll.offset, 72);
    });
  });

  testWidgets('reduced motion docks immediately at narrow large-text size',
      (tester) async {
    await exercise(tester, test: (docked, text, focus, scroll) async {
      await mount(
        tester,
        docked: docked,
        text: text,
        focus: focus,
        scroll: scroll,
        reduceMotion: true,
        textScale: 2,
      );
      final field = find.byKey(fieldKey);
      expect(tester.getTopLeft(field).dy, greaterThan(100));
      docked.value = true;
      await tester.pump();
      expect(tester.getTopLeft(field).dy, 12);
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('keyboard docks idle input and keeps a usable scrollable body',
      (tester) async {
    await exercise(tester, test: (docked, text, focus, scroll) async {
      await mount(
        tester,
        docked: docked,
        text: text,
        focus: focus,
        scroll: scroll,
        keyboardHeight: 380,
        textScale: 2,
      );
      expect(docked.value, isFalse);
      expect(tester.getTopLeft(find.byKey(fieldKey)).dy, 12);
      expect(tester.getSize(find.byKey(resultsKey)).height, greaterThan(45));
      expect(tester.takeException(), isNull);
    });
  });
}

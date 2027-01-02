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
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final scale in [1.0, 2.0]) {
      testWidgets('submitted and live search match at $width dp and $scale x',
          (tester) async {
        await tester.binding.setSurfaceSize(Size(width, 700));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        await tester.pumpWidget(MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(
                size: Size(width, 700), textScaler: TextScaler.linear(scale)),
            child: Scaffold(
                body: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(children: [
                PillSearchField(
                    key: const ValueKey('live'),
                    hintText: 'Search books',
                    onChanged: (_) {}),
                PillSearchField(
                    key: const ValueKey('submit'),
                    hintText: 'Search books',
                    inlineSubmit: true,
                    onSubmitted: (_) {}),
              ]),
            )),
          ),
        ));
        final live = find.byKey(const ValueKey('live'));
        final submit = find.byKey(const ValueKey('submit'));
        expect(tester.getSize(live), tester.getSize(submit));
        BoxDecoration shell(Finder field) => tester
            .widget<Container>(find
                .descendant(
                  of: field,
                  matching: find.byWidgetPredicate(
                      (w) => w is Container && w.decoration is BoxDecoration),
                )
                .first)
            .decoration! as BoxDecoration;
        final liveShell = shell(live);
        final submitShell = shell(submit);
        expect(liveShell.color, submitShell.color);
        expect(liveShell.border, submitShell.border);
        expect(liveShell.borderRadius, submitShell.borderRadius);
        final liveField = tester.widget<TextField>(
            find.descendant(of: live, matching: find.byType(TextField)));
        final submitField = tester.widget<TextField>(
            find.descendant(of: submit, matching: find.byType(TextField)));
        expect(liveField.decoration!.contentPadding,
            submitField.decoration!.contentPadding);
        expect(liveField.style, submitField.style);
        expect(
            liveField.decoration!.hintStyle, submitField.decoration!.hintStyle);
        expect(
            find.byKey(const ValueKey('inline-search-submit')), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('overrides global InputDecorationTheme borders to avoid double box',
      (tester) async {
    final outline = OutlineInputBorder(
      borderRadius: BorderRadius.circular(8),
      borderSide: const BorderSide(color: Colors.red, width: 2),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(
          inputDecorationTheme: InputDecorationTheme(
            border: outline,
            enabledBorder: outline,
            focusedBorder: outline,
            disabledBorder: outline,
            errorBorder: outline,
            focusedErrorBorder: outline,
          ),
        ),
        home: const Scaffold(
          body: PillSearchField(hintText: 'Search'),
        ),
      ),
    );

    final field = tester.widget<TextField>(find.byType(TextField));
    final dec = field.decoration!;
    expect(dec.filled, isFalse);
    expect(dec.border, InputBorder.none);
    expect(dec.enabledBorder, InputBorder.none);
    expect(dec.focusedBorder, InputBorder.none);
    expect(dec.disabledBorder, InputBorder.none);
    expect(dec.errorBorder, InputBorder.none);
    expect(dec.focusedErrorBorder, InputBorder.none);
  });
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/ui/app_search_field.dart';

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
          body: AppSearchField(
            controller: controller,
            label: 'Search channels',
            hintText: 'Search by name',
            onChanged: changes.add,
          ),
        ),
      ),
    );
    expect(find.text('Search channels'), findsOneWidget);
    expect(find.byTooltip('Clear search'), findsNothing);
    await tester.enterText(find.byType(TextField), 'CFC');
    await tester.pump();
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pump();
    expect(controller.text, isEmpty);
    expect(changes, ['CFC', '']);
    expect(find.byTooltip('Clear search'), findsNothing);
  });

  testWidgets('Bible-style search submits only on the keyboard search action', (
    tester,
  ) async {
    final controller = TextEditingController(text: 'Grace');
    addTearDown(controller.dispose);
    final submissions = <String>[];
    var clears = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppSearchField(
            controller: controller,
            label: 'Search Bible',
            hintText: 'Search verses or references',
            onSubmitted: submissions.add,
            onClear: () => clears++,
            showSearchIcon: false,
          ),
        ),
      ),
    );
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pump();
    expect(clears, 1);
    await tester.enterText(find.byType(TextField), 'John 3:16');
    expect(submissions, isEmpty);
    await tester.testTextInput.receiveAction(TextInputAction.search);
    expect(submissions, ['John 3:16']);
  });
}

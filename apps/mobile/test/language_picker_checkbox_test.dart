import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/ui/channel_selection_indicator.dart';
import 'package:mobile/shared/ui/language_list_tile.dart';
import 'package:mobile/shared/ui/language_picker_sheet.dart';

void main() {
  testWidgets('language search keeps independent selections and applies them',
      (tester) async {
    const languages = {
      'en', 'ta', 'hi', 'kn', 'te', 'ml', 'es', 'fr', 'de', 'ro',
      'pt', 'it', 'mr', 'bn', 'gu', 'pa', 'or', 'ur', 'ja', 'ko',
    };
    Set<String>? applied;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => showModalBottomSheet<void>(
                context: context,
                isScrollControlled: true,
                builder: (_) => LanguagePickerSheet(
                  selectedLanguages: const {'en'},
                  availableLanguages: languages.toList(),
                  itemCounts: {for (final code in languages) code: 1},
                  searchThreshold: 1,
                  onLanguagesSelected: (value) => applied = value,
                ),
              ),
              child: const Text('Open language picker'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open language picker'));
    await tester.pumpAndSettle();
    final list = find.byType(ListView);
    expect(list, findsOneWidget);
    final scrollable = find.descendant(
      of: list,
      matching: find.byType(Scrollable),
    );
    final position = tester.state<ScrollableState>(scrollable).position;
    expect(position.maxScrollExtent, greaterThan(0.0));
    await tester.drag(list, const Offset(0, -160));
    await tester.pumpAndSettle();
    expect(position.pixels, greaterThan(0.0));
    position.jumpTo(0.0);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'Tamil');
    await tester.pumpAndSettle();
    final tamil = find.widgetWithText(LanguageListTile, 'Tamil');
    final mark = find.descendant(
      of: tamil,
      matching: find.byType(ChannelSelectionIndicator),
    );
    expect(tester.widget<ChannelSelectionIndicator>(mark).selected, isFalse);

    expect(tamil, findsOneWidget);
    await tester.tap(tamil);
    await tester.pumpAndSettle();
    expect(tester.widget<ChannelSelectionIndicator>(mark).selected, isTrue);

    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(applied, {'en', 'ta'});
  });
}

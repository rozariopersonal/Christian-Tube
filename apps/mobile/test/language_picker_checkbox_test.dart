import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/ui/channel_selection_indicator.dart';
import 'package:mobile/shared/ui/language_list_tile.dart';
import 'package:mobile/shared/ui/language_picker_sheet.dart';

void main() {
  testWidgets('language search keeps independent selections and applies them',
      (tester) async {
    const languages = {'en', 'ta', 'hi', 'kn', 'te', 'ml'};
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
    expect(find.byType(Scrollable), isNotEmpty);

    await tester.enterText(find.byType(TextField), 'Tamil');
    await tester.pumpAndSettle();
    final tamil = find.widgetWithText(LanguageListTile, 'Tamil');
    final mark = find.descendant(
      of: tamil,
      matching: find.byType(ChannelSelectionIndicator),
    );
    expect(tester.widget<ChannelSelectionIndicator>(mark).selected, isFalse);

    await tester.tap(find.text('Tamil'));
    await tester.pumpAndSettle();
    expect(tester.widget<ChannelSelectionIndicator>(mark).selected, isTrue);

    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(applied, {'en', 'ta'});
  });
}

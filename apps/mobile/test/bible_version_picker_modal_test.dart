import 'package:mobile/shared/ui/bible_translation_list.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/ui/bible_version_picker_sheet.dart';
import 'package:mobile/features/engines/scripture/services/bible_recent_versions_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('reader sheet delegates selection without recording at $width',
        (tester) async {
      tester.view.physicalSize = Size(width, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      String? selected;
      await tester.pumpWidget(MaterialApp(
          home: Scaffold(
        body: Builder(
            builder: (context) => ElevatedButton(
                  onPressed: () => BibleVersionPickerSheet.show(context,
                      activeVersionId: 'NIV',
                      onSelectVersion: (id) => selected = id),
                  child: const Text('Open'),
                )),
      )));
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      expect(find.text('Bible Translation'), findsOneWidget);
      expect(find.text('Manage & Download More Translations'), findsNothing);
      await tester.enterText(find.byType(TextField), 'NIV');
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: find.byType(BibleVersionSelectionRow), matching: find.text('NIV')));
      await tester.pumpAndSettle();
      expect(selected, 'NIV');
      expect(await BibleRecentVersionsService().getRecentVersions(), isEmpty);
      expect(await BibleRecentVersionsService().getFrequencyMap(), isEmpty);
      expect(tester.takeException(), isNull);
    });
  }
}

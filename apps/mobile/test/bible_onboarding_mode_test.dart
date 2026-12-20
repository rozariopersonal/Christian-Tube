import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_bible_version_step.dart';
import 'package:mobile/shared/ui/bible_translation_list.dart';

void main() {
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final brightness in Brightness.values) {
      testWidgets('onboarding picker at $width in $brightness', (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(width, 800);
        addTearDown(tester.view.reset);
        String selected = 'WEB';
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(brightness: brightness).copyWith(
            extensions: [
              brightness == Brightness.dark ? AppTokens.dark : AppTokens.light
            ],
          ),
          home: Scaffold(
              body: SingleChildScrollView(
                  child: StatefulBuilder(
            builder: (context, setState) => OnboardingBibleVersionStep(
              bibles: [
                BibleDownloadManager.getMeta('WEB'),
                BibleDownloadManager.getMeta('NLT'),
                BibleDownloadManager.getMeta('TAOBVSI')
              ],
              languages: const ['en'],
              selectedBibleId: selected,
              onSelectBible: (id) => setState(() => selected = id),
            ),
          ))),
        ));
        expect(find.byType(BibleTranslationList), findsOneWidget);
        await tester.enterText(find.byType(TextField), 'NLT');
        await tester.pumpAndSettle();
        final row = find.descendant(of: find.byType(BibleVersionSelectionRow), matching: find.text('NLT'));
        expect(row, findsOneWidget);
        await tester.ensureVisible(row);
        await tester.tap(row);
        await tester.pumpAndSettle();
        expect(selected, 'NLT');
        expect(find.text('This translation needs an internet connection.'),
            findsOneWidget);
        await tester.enterText(find.byType(TextField), 'TAOBVSI');
        await tester.pumpAndSettle();
        expect(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == 'TAOBVSI'), findsNothing);
        expect(find.text('No matching translations'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}

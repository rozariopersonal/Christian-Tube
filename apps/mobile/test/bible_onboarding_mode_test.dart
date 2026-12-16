import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_bible_version_step.dart';

void main() {
  testWidgets('reading choices are usable at 320dp and belong to the selected Bible',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    String selected = 'KJV';
    bool? mode;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: Scaffold(body: SingleChildScrollView(child: StatefulBuilder(
        builder: (context, setState) => OnboardingBibleVersionStep(
          bibles: [BibleDownloadManager.getMeta('KJV'), BibleDownloadManager.getMeta('NLT')],
          selectedBibleId: selected,
          languageNames: 'English',
          downloadForOffline: mode,
          onSelectBible: (id) => setState(() => selected = id),
          onReadingModeChanged: (value) => setState(() => mode = value),
        ),
      ))),
    ));

    await tester.tap(find.text('Download at end of setup'));
    await tester.pump();
    expect(mode, isTrue);
    await tester.tap(find.text('Read online'));
    await tester.pump();
    expect(mode, isFalse);
    await tester.tap(find.text('Download when first opened'));
    await tester.pump();
    expect(mode, isNull);
    await tester.ensureVisible(find.text('NLT').last);
    await tester.tap(find.text('NLT').last);
    await tester.pump();
    expect(selected, 'NLT');
    expect(find.text('Download at end of setup'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}

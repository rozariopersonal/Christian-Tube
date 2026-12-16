import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/onboarding/widgets/onboarding_bible_version_step.dart';

void main() {
  testWidgets('320dp picker explains setup download without separate mode buttons',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    String selected = 'WEB';
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: Scaffold(body: SingleChildScrollView(child: StatefulBuilder(
        builder: (context, setState) => OnboardingBibleVersionStep(
          bibles: [BibleDownloadManager.getMeta('WEB'), BibleDownloadManager.getMeta('NLT')],
          selectedBibleId: selected,
          languageNames: 'English',
          onSelectBible: (id) => setState(() => selected = id),
        ),
      ))),
    ));

    expect(find.text('This translation will download during setup.'), findsOneWidget);
    expect(find.byType(ChoiceChip), findsNothing);
    await tester.ensureVisible(find.text('NLT').last);
    await tester.tap(find.text('NLT').last);
    await tester.pump();
    expect(selected, 'NLT');
    expect(find.text('This translation needs an internet connection.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}

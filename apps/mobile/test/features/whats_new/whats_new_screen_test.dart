import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/whats_new/models/whats_new_models.dart';
import 'package:mobile/features/whats_new/screens/whats_new_screen.dart';

void main() {
  testWidgets('explains when a version has no highlights', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: [AppTokens.light]),
      home: WhatsNewScreen(
        release: const WhatsNewRelease(
            version: '2.4.9', showOnUpdate: false, items: []),
        onContinue: () {},
      ),
    ));
    expect(find.text('Release highlights are unavailable for this version.'),
        findsOneWidget);
  });

  testWidgets(
      'shows version highlights and expands details at supported widths',
      (tester) async {
    var continued = false;
    const release = WhatsNewRelease(
      version: '2.4.9',
      previousVersion: '2.4.8',
      showOnUpdate: true,
      items: [
        WhatsNewItem(
            id: 'brief',
            badge: WhatsNewBadge.fix,
            title: 'Quick fix',
            summary: 'Saved audio works.',
            detail: ''),
        WhatsNewItem(
            id: 'reader',
            badge: WhatsNewBadge.newFeature,
            title: 'Reading controls',
            summary: 'Choose a view.',
            detail: 'Reader settings are available.'),
      ],
    );
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      for (final tokens in [AppTokens.light, AppTokens.dark]) {
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          home: WhatsNewScreen(
              key: UniqueKey(),
              release: release,
              onContinue: () => continued = true),
        ));
        await tester.pumpAndSettle();
        expect(find.text('Highlights since v2.4.8.'), findsOneWidget);
        expect(find.text('Reader settings are available.', findRichText: true),
            findsOneWidget);
        await tester.tap(find.text('Reading controls'));
        await tester.pumpAndSettle();
        expect(find.text('Reader settings are available.', findRichText: true),
            findsNothing);
        expect(tester.takeException(), isNull);
      }
    }
    await tester.tap(find.text('Continue to App'));
    expect(continued, isTrue);
    await tester.binding.setSurfaceSize(null);
  });
}

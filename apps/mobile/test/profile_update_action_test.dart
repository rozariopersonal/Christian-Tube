import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/profile/services/profile_update_action.dart';
import 'package:mobile/features/profile/widgets/profile_settings_links.dart';

void main() {
  testWidgets('update check handles latest and prevents duplicate checks',
      (tester) async {
    final theme = ThemeService();
    final pending = Completer<Map<String, dynamic>?>();
    var calls = 0;
    await tester.pumpWidget(MaterialApp(
        theme: theme.lightTheme,
        home: Scaffold(
          body: ProfileUpdateAction(
              version: '2.0.0',
              checkForUpdate: () {
                calls++;
                return pending.future;
              }),
        )));
    expect(find.textContaining('Current version:'), findsOneWidget);
    await tester.tap(find.text('Check for Updates'));
    await tester.pump();
    await tester.tap(find.text('Check for Updates'));
    expect(calls, 1);
    pending.complete(null);
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('You are on the latest version!'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    theme.dispose();
  });

  for (final fail in [false, true]) {
    testWidgets('update check handles ${fail ? "failure" : "available update"}',
        (tester) async {
      var shown = false;
      await tester.pumpWidget(MaterialApp(
          home: Scaffold(
              body: Builder(
        builder: (context) => TextButton(
            onPressed: () => ProfileUpdateActionService.check(
                  context,
                  checkForUpdate: () async {
                    if (fail) throw StateError('offline');
                    return {'version': '3.0'};
                  },
                  showPopup: (context, data) async {
                    expect(data['version'], '3.0');
                    shown = true;
                  },
                ),
            child: const Text('Check')),
      ))));
      await tester.tap(find.text('Check'));
      await tester.pumpAndSettle();
      expect(shown, !fail);
      if (fail) {
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();
        expect(find.text('Could not check for updates. Please try again.'),
            findsOneWidget);
      }
    });
  }
}

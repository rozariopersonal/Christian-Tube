import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/shared/ui/app_feedback_state.dart';

void main() {
  testWidgets('feedback distinctions remain readable and announced', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    addTearDown(semantics.dispose);
    await tester.binding.setSurfaceSize(const Size(320, 250));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    for (final (kind, title, icon) in [
      (AppFeedbackKind.empty, 'Nothing downloaded', Icons.inbox_outlined),
      (AppFeedbackKind.offline, 'You are offline', Icons.cloud_off_outlined),
      (
        AppFeedbackKind.success,
        'Download complete',
        Icons.check_circle_outline_rounded,
      ),
    ]) {
      await tester.pumpWidget(
        MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(2)),
            child: child!,
          ),
          home: Scaffold(
            body: AppFeedbackState(kind: kind, title: title),
          ),
        ),
      );
      expect(find.bySemanticsLabel(title), findsOneWidget);
      expect(find.byIcon(icon), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('Retry remains independently keyboard accessible', (
    tester,
  ) async {
    var retries = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppFeedbackState(
            kind: AppFeedbackKind.error,
            title: 'Could not load',
            action: AppFeedbackRetry(onPressed: () => retries++),
          ),
        ),
      ),
    );
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(retries, 1);
  });
}

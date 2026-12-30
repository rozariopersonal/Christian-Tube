import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/app_toast.dart';

void main() {
  Widget harness(Widget child, {AppTokens tokens = AppTokens.light}) {
    return MaterialApp(
      theme: ThemeData(
        brightness: tokens.isDark ? Brightness.dark : Brightness.light,
        extensions: [tokens],
      ),
      home: Scaffold(body: child),
    );
  }

  for (final variant in AppToastVariant.values) {
    testWidgets('AppToast renders $variant with message and dismiss button', (
      tester,
    ) async {
      await tester.pumpWidget(
        harness(
          Builder(
            builder: (context) => ElevatedButton(
              onPressed: () => AppToast.show(
                context,
                'Toast for ${variant.name}',
                variant: variant,
              ),
              child: const Text('Show'),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Show'));
      await tester.pumpAndSettle();

      expect(find.text('Toast for ${variant.name}'), findsOneWidget);
      expect(find.byTooltip('Dismiss'), findsOneWidget);

      await tester.tap(find.byTooltip('Dismiss'));
      await tester.pumpAndSettle();
      expect(find.text('Toast for ${variant.name}'), findsNothing);
    });
  }

  testWidgets('AppToast invokes action callback and dismisses', (tester) async {
    var tapped = false;
    await tester.pumpWidget(
      harness(
        Builder(
          builder: (context) => ElevatedButton(
            onPressed: () => AppToast.show(
              context,
              'Saved item',
              variant: AppToastVariant.success,
              actionLabel: 'Undo',
              onAction: () => tapped = true,
            ),
            child: const Text('Show'),
          ),
        ),
        tokens: AppTokens.dark,
      ),
    );

    await tester.tap(find.text('Show'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(tapped, isTrue);
    expect(find.text('Saved item'), findsNothing);
  });
}

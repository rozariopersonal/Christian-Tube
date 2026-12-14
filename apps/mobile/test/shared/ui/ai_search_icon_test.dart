import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/ai_search_icon.dart';

void main() {
  Widget wrapWithTheme(Widget child, {Brightness brightness = Brightness.light}) {
    final tokens = brightness == Brightness.dark ? AppTokens.dark : AppTokens.light;
    return MaterialApp(
      theme: ThemeData(
        brightness: brightness,
        extensions: [tokens],
      ),
      home: Scaffold(
        body: Center(child: child),
      ),
    );
  }

  group('AiSearchIcon', () {
    testWidgets('renders at default 24dp size in light and dark themes', (tester) async {
      for (final brightness in Brightness.values) {
        await tester.pumpWidget(
          wrapWithTheme(const AiSearchIcon(), brightness: brightness),
        );
        final sizedBox = tester.widget<SizedBox>(
          find.descendant(
            of: find.byType(AiSearchIcon),
            matching: find.byType(SizedBox),
          ),
        );
        expect(sizedBox.width, 24);
        expect(sizedBox.height, 24);
        expect(
          find.descendant(
            of: find.byType(AiSearchIcon),
            matching: find.byType(CustomPaint),
          ),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('supports custom size and color overrides', (tester) async {
      await tester.pumpWidget(
        wrapWithTheme(
          const AiSearchIcon(
            size: 32,
            color: Colors.blue,
            sparkleColor: Colors.amber,
          ),
        ),
      );
      final sizedBox = tester.widget<SizedBox>(
        find.descendant(
          of: find.byType(AiSearchIcon),
          matching: find.byType(SizedBox),
        ),
      );
      expect(sizedBox.width, 32);
      expect(sizedBox.height, 32);
      expect(tester.takeException(), isNull);
    });
  });
}

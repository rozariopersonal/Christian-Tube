import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';

void main() {
  testWidgets('range bands render through wrapped text at supported widths',
      (tester) async {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: width - 48,
              child: TextRangeHighlightLayer(
                ranges: const [
                  TextRangePaint(TextRange(start: 5, end: 45), Colors.amber),
                ],
                child: const Text(
                  'A sentence wraps over multiple visual lines when the reader window is narrow.',
                  style: TextStyle(fontSize: 22, height: 1.8),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
      expect(tester.takeException(), isNull, reason: 'width $width');
    }
    tester.view.resetPhysicalSize();
  });
}

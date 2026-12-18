import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/ui/widgets/reader_font_card.dart';

/// Allows small rasterization differences between Windows and Linux.
class _ReaderCardGoldenComparator extends LocalFileComparator {
  _ReaderCardGoldenComparator(super.testFile);

  @override
  Future<bool> compare(Uint8List imageBytes, Uri golden) async {
    final result = await GoldenFileComparator.compareLists(
      imageBytes,
      await getGoldenBytes(golden),
    );
    if (result.passed || result.diffPercent <= 0.01) return true;
    final error = await generateFailureOutput(result, golden, basedir);
    throw FlutterError(error);
  }
}

void main() {
  setUpAll(() {
    goldenFileComparator = _ReaderCardGoldenComparator(
      Uri.parse('test/goldens/reader_font_cards_test.dart'),
    );
  });
  for (final entry
      in {'light': AppTokens.light, 'dark': AppTokens.dark}.entries) {
    testWidgets('Reader font cards in ${entry.key}', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(360, 360);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(
          brightness: entry.value.isDark ? Brightness.dark : Brightness.light,
          extensions: [entry.value],
        ),
        home: Scaffold(
          backgroundColor: entry.value.background,
          body: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(children: [
              ReaderFontCard(
                font: const ScriptureFontOption(
                    id: 'Lora', name: 'Lora', subtitle: 'Warm Editorial'),
                sample: 'The Lord is my light and my salvation.',
                family: 'serif',
                selected: true,
                ready: true,
                loading: false,
                failed: false,
                onTap: () {},
              ),
              const SizedBox(height: 12),
              ReaderFontCard(
                font: const ScriptureFontOption(
                    id: 'Outfit', name: 'Outfit', subtitle: 'Modern Clean'),
                sample: 'The Lord is my light and my salvation.',
                family: 'Outfit',
                selected: false,
                ready: false,
                loading: false,
                failed: false,
                onTap: () {},
              ),
            ]),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      await expectLater(find.byType(Scaffold),
          matchesGoldenFile('reader_font_cards_${entry.key}.png'));
    });
  }
}

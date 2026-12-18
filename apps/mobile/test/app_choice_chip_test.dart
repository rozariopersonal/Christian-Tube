import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';

void main() {
  for (final brightness in Brightness.values) {
    testWidgets('onboarding choice chip works in ${brightness.name} mode', (
      tester,
    ) async {
      final theme = ThemeData(brightness: brightness);
      var selected = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) => Wrap(
                children: [
                  AppChoiceChip(
                    label: 'Option',
                    selected: selected,
                    onSelected: (value) => setState(() => selected = value),
                  ),
                  const AppChoiceChip(
                    label: 'Unavailable',
                    selected: false,
                    onSelected: null,
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      final option = find.widgetWithText(ChoiceChip, 'Option');
      final chip = tester.widget<ChoiceChip>(option);
      expect(chip.selected, isFalse);
      expect(chip.showCheckmark, isTrue);
      expect(
        tester.getSize(option).height,
        greaterThanOrEqualTo(AppDimens.minTouchTarget),
      );
      expect(
        (chip.shape! as RoundedRectangleBorder).borderRadius,
        BorderRadius.circular(AppDimens.radiusPill),
      );
      await tester.tap(option);
      await tester.pumpAndSettle();
      final updated = tester.widget<ChoiceChip>(option);
      expect(updated.selected, isTrue);
      expect(updated.selectedColor, theme.colorScheme.primary);
      expect(updated.labelStyle?.color, theme.colorScheme.onPrimary);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Unavailable'))
            .onSelected,
        isNull,
      );
    });
  }
}

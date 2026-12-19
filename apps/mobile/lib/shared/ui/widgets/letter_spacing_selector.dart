import 'package:flutter/material.dart';
import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../services/reader_appearance.dart';
import '../app_choice_chip.dart';

class LetterSpacingSelector extends StatelessWidget {
  const LetterSpacingSelector({super.key, required this.appearance, this.onChanged});
  final ReaderAppearance appearance;
  final ValueChanged<double>? onChanged;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: appearance,
    builder: (context, _) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Letter Spacing', style: Theme.of(context).textTheme.titleSmall?.copyWith(color: context.tokens.onSurface)),
        Wrap(spacing: AppDimens.sm, children: [
          for (final entry in const [(-0.2, 'Condensed'), (0.0, 'Normal'), (0.5, 'Wide')])
            AppChoiceChip(
              label: entry.$2, selected: appearance.letterSpacing == entry.$1,
              onSelected: (_) {
                if (onChanged != null) {
                  onChanged!(entry.$1);
                } else {
                  appearance.letterSpacing = entry.$1;
                }
              },
            ),
        ]),
      ],
    ),
  );
}

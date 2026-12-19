import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';

/// Heading and optional Moments filter for media search.
class MediaSearchHeading extends StatelessWidget {
  const MediaSearchHeading({
    super.key,
    required this.shorts,
    required this.momentsSelected,
    required this.onMomentsChanged,
  });

  final bool shorts;
  final bool momentsSelected;
  final ValueChanged<bool> onMomentsChanged;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final style = Theme.of(context).textTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.w600,
        );
    final title =
        Text(shorts ? 'Search Shorts' : 'Search Videos', style: style);
    if (shorts) {
      return Align(alignment: AlignmentDirectional.centerStart, child: title);
    }
    final chip = FilterChip(
      label: const Text('Moments'),
      selected: momentsSelected,
      onSelected: onMomentsChanged,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      ),
      backgroundColor: tokens.surfaceVariant,
      selectedColor: Theme.of(context).colorScheme.primaryContainer,
      side: BorderSide(color: tokens.surfaceBorder),
    );
    return LayoutBuilder(builder: (context, constraints) {
      double measure(String text, TextStyle? style) {
        final painter = TextPainter(
          text: TextSpan(text: text, style: style),
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
          maxLines: 1,
        )..layout();
        final width = painter.width;
        painter.dispose();
        return width;
      }

      // Reserve space for the chip padding and its selected checkmark.
      final requiredWidth = measure('Search Videos', style) +
          measure('Moments', Theme.of(context).textTheme.labelLarge) +
          76;
      if (requiredWidth > constraints.maxWidth) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title,
            const SizedBox(height: 4),
            Align(alignment: AlignmentDirectional.centerEnd, child: chip),
          ],
        );
      }
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [Flexible(child: title), chip],
      );
    });
  }
}

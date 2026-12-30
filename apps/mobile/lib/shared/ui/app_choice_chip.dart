import 'package:flutter/material.dart';

import '../../core/dimens.dart';
import '../../core/theme/app_tokens.dart';

/// A single-choice option using the onboarding language pill appearance.
class AppChoiceChip extends StatelessWidget {
  const AppChoiceChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onSelected,
    this.icon,
    this.avatar,
    this.selectionColor,
    this.selectionBorderColor,
    this.showCheckmark = true,
  }) : assert(icon == null || avatar == null);

  final String label;
  final bool selected;
  final ValueChanged<bool>? onSelected;
  final IconData? icon;
  final Widget? avatar;

  /// When supplied, selection uses a tinted surface and colored outline.
  final Color? selectionColor;
  final Color? selectionBorderColor;
  final bool showCheckmark;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final tokens = context.tokens;
    final outlineSelection = selectionColor != null;
    final selectedColor = selectionColor ?? scheme.primary;
    return ChoiceChip(
      label: Text(label),
      labelStyle: theme.textTheme.bodyMedium?.copyWith(
        fontSize: 13,
        fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
        color:
            selected && !outlineSelection ? scheme.onPrimary : tokens.onSurface,
      ),
      avatar: avatar ??
          (icon == null
              ? null
              : Icon(
                  icon,
                  size: 16,
                  color: selected
                      ? (outlineSelection ? tokens.onSurface : scheme.onPrimary)
                      : scheme.primary,
                )),
      selected: selected,
      onSelected: onSelected,
      showCheckmark: showCheckmark,
      checkmarkColor: outlineSelection ? tokens.onSurface : scheme.onPrimary,
      selectedColor: outlineSelection
          ? Color.alphaBlend(
              selectedColor.withValues(alpha: 0.12), tokens.surface)
          : scheme.primary,
      backgroundColor: tokens.surfaceVariant,
      side: BorderSide(
        color: selected
            ? selectionBorderColor ?? selectedColor
            : tokens.surfaceBorder,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      ),
      materialTapTargetSize: MaterialTapTargetSize.padded,
    );
  }
}

import 'package:flutter/material.dart';

import '../../core/dimens.dart';
import '../../core/theme/app_tokens.dart';

/// An outlined action with a compact visual surface and an accessible label.
class CompactActionPill extends StatelessWidget {
  const CompactActionPill({
    super.key,
    required this.label,
    this.icon,
    required this.onTap,
    this.selected = false,
    this.selectedColor,
    this.iconOnly = false,
    this.accent = false,
    this.semanticIdentifier,
    this.filled = false,
    this.dense = false,
    this.large = false,
  });

  final String label;
  final IconData? icon;
  final VoidCallback onTap;
  final bool selected;
  final Color? selectedColor;
  final bool iconOnly;
  final bool accent;
  final String? semanticIdentifier;
  final bool filled;
  final bool dense;
  final bool large;

  static TextStyle labelStyle(BuildContext context, {bool large = false}) {
    final theme = Theme.of(context).textTheme;
    return (large ? theme.labelLarge! : theme.labelMedium!)
        .copyWith(fontWeight: FontWeight.w500);
  }

  static double textWidth(BuildContext context, String label,
      {bool large = false}) {
    final painter = TextPainter(
      text: TextSpan(text: label, style: labelStyle(context, large: large)),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final width = painter.width;
    painter.dispose();
    return width;
  }

  static double widthFor(BuildContext context, String label,
      {bool dense = false, bool large = false}) {
    final width = textWidth(context, label, large: large) +
        (large
            ? 44
            : dense
                ? 28
                : 32);
    final minimum = large ? AppDimens.minTouchTarget : 36.0;
    return width < minimum ? minimum : width;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final active = selectedColor ?? t.accent;
    final filledSurface = filled && (selected || accent);
    final foreground = selected
        ? active
        : accent
            ? t.accentText
            : t.onSurfaceMuted;
    final radius = BorderRadius.circular(AppDimens.radiusPill);
    return Semantics(
      identifier: semanticIdentifier,
      button: true,
      selected: selected,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: Tooltip(
          message: label,
          child: InkWell(
            onTap: onTap,
            borderRadius: radius,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minWidth: large ? AppDimens.minTouchTarget : 36,
                minHeight: large ? AppDimens.minTouchTarget : 36,
              ),
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: Container(
                  padding: EdgeInsets.symmetric(
                      horizontal: large
                          ? 10
                          : dense
                              ? 4
                              : 6,
                      vertical: large ? 6 : 3),
                  decoration: BoxDecoration(
                    borderRadius: radius,
                    color: filledSurface
                        ? active
                        : selected
                            ? Color.alphaBlend(
                                active.withValues(alpha: .12), t.surface)
                            : accent
                                ? Color.alphaBlend(
                                    t.accent.withValues(alpha: .10), t.surface)
                                : t.surfaceVariant,
                    border: Border.all(
                        color: filledSurface || selected
                            ? active
                            : accent
                                ? t.accent.withValues(alpha: .35)
                                : t.surfaceBorder),
                  ),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (icon != null) ...[
                      Icon(icon,
                          size: large ? 18 : 16,
                          color: filledSurface ? t.onAccent : foreground),
                      if (!iconOnly) SizedBox(width: large ? 6 : 4),
                    ],
                    if (!iconOnly) ...[
                      Text(label,
                          style: labelStyle(context, large: large).copyWith(
                              color: filledSurface
                                  ? t.onAccent
                                  : selected || accent
                                      ? foreground
                                      : t.onSurface)),
                    ],
                  ]),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

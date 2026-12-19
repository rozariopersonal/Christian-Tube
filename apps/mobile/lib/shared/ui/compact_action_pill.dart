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

  static TextStyle labelStyle(BuildContext context) => Theme.of(context)
      .textTheme
      .labelMedium!
      .copyWith(fontWeight: FontWeight.w500);

  static double textWidth(BuildContext context, String label) {
    final painter = TextPainter(
      text: TextSpan(text: label, style: labelStyle(context)),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final width = painter.width;
    painter.dispose();
    return width;
  }

  static double widthFor(BuildContext context, String label,
      {bool dense = false}) {
    final width = textWidth(context, label) + (dense ? 28 : 32);
    return width < 36 ? 36 : width;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final active = selectedColor ?? t.accent;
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
              constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: Container(
                  padding: EdgeInsets.symmetric(
                      horizontal: dense ? 4 : 6, vertical: 3),
                  decoration: BoxDecoration(
                    borderRadius: radius,
                    color: selected && filled
                        ? active
                        : selected
                            ? Color.alphaBlend(
                                active.withValues(alpha: .12), t.surface)
                            : accent
                                ? Color.alphaBlend(
                                    t.accent.withValues(alpha: .10), t.surface)
                                : t.surfaceVariant,
                    border: Border.all(
                        color: selected
                            ? active
                            : accent
                                ? t.accent.withValues(alpha: .35)
                                : t.surfaceBorder),
                  ),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (icon != null) ...[
                      Icon(icon,
                          size: 16,
                          color: selected && filled ? t.onAccent : foreground),
                      if (!iconOnly) const SizedBox(width: 4),
                    ],
                    if (!iconOnly) ...[
                      Text(label,
                          style: labelStyle(context).copyWith(
                              color: selected && filled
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

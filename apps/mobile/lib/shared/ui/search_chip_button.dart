import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// Unified `8px`-radius chip-style button used across Search, Feed filter bars,
/// filter sheets, and mode toggles.
class SearchChipButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final Widget? leading;
  final Widget? trailing;
  final bool selected;
  final bool outlined;
  final bool enabled;
  final bool isLoading;
  final double? maxWidth;
  final String? semanticLabel;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;

  const SearchChipButton({
    super.key,
    required this.label,
    this.icon,
    this.leading,
    this.trailing,
    this.selected = false,
    this.outlined = false,
    this.enabled = true,
    this.isLoading = false,
    this.maxWidth,
    this.semanticLabel,
    this.onTap,
    this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final bgColor = selected ? tokens.onSurface : tokens.surfaceVariant;
    final fgColor = selected ? tokens.surface : tokens.onSurfaceMuted;
    final activeFg = selected ? tokens.surface : tokens.onSurface;
    final labelColor = outlined ? activeFg : fgColor;

    final inner = Container(
      constraints: const BoxConstraints(minHeight: 34),
      padding: padding,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (isLoading) ...[
            SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: labelColor,
              ),
            ),
            const SizedBox(width: 6),
          ] else if (leading != null) ...[
            leading!,
            const SizedBox(width: 6),
          ] else if (icon != null) ...[
            Icon(icon, size: 16, color: labelColor),
            const SizedBox(width: 6),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13,
                fontWeight: selected ? FontWeight.bold : FontWeight.w600,
                color: labelColor,
              ),
            ),
          ),
          if (trailing != null) ...[
            const SizedBox(width: 6),
            trailing!,
          ],
        ],
      ),
    );

    final Widget constrained = maxWidth != null
        ? ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth!),
            child: inner,
          )
        : inner;

    final BorderSide side = outlined && !selected
        ? BorderSide(color: tokens.surfaceBorder, width: 1)
        : BorderSide.none;

    final Widget surface = Material(
      color: bgColor,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(8),
        side: side,
      ),
      clipBehavior: Clip.antiAlias,
      child: !enabled || onTap == null
          ? constrained
          : InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(8),
              child: constrained,
            ),
    );

    return Semantics(
      button: true,
      selected: selected,
      enabled: enabled,
      label: semanticLabel ?? label,
      child: AnimatedOpacity(
        duration: const Duration(milliseconds: 140),
        opacity: enabled ? 1.0 : 0.45,
        child: surface,
      ),
    );
  }
}

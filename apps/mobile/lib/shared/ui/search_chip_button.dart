import 'package:flutter/material.dart';

import '../../core/dimens.dart';
import '../../core/theme/app_tokens.dart';

/// Compact chip-style button used across Search, Feed filter bars,
/// filter sheets, and mode toggles.
class SearchChipButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final Widget? leading;
  final Widget? trailing;
  final bool selected;

  /// Paints the selected state in the accent color instead of inverse-surface.
  final bool accentSelected;
  final bool outlined;
  final bool useOnboardingStyle;
  final bool enabled;
  final bool isLoading;
  final double? maxWidth;
  final Color? backgroundColor;
  final double labelFontSize;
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
    this.accentSelected = false,
    this.outlined = false,
    this.useOnboardingStyle = false,
    this.enabled = true,
    this.isLoading = false,
    this.maxWidth,
    this.backgroundColor,
    this.labelFontSize = 13,
    this.semanticLabel,
    this.onTap,
    this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final scheme = Theme.of(context).colorScheme;
    final radius = BorderRadius.circular(
      useOnboardingStyle ? AppDimens.radiusPill : 8,
    );
    final selBg = useOnboardingStyle
        ? scheme.primary
        : (accentSelected ? context.accent : tokens.onSurface);
    final selFg = useOnboardingStyle
        ? scheme.onPrimary
        : accentSelected
            ? tokens.onAccent
            : tokens.surface;
    final bgColor = selected ? selBg : backgroundColor ?? tokens.surfaceVariant;
    final fgColor = selected ? selFg : tokens.onSurfaceMuted;
    final activeFg = selected ? selFg : tokens.onSurface;
    final labelColor = outlined || useOnboardingStyle ? activeFg : fgColor;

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
                fontSize: labelFontSize,
                fontWeight: useOnboardingStyle
                    ? (selected ? FontWeight.w600 : FontWeight.w500)
                    : (selected ? FontWeight.bold : FontWeight.w600),
                color: labelColor,
              ),
            ),
          ),
          if (trailing != null) ...[const SizedBox(width: 6), trailing!],
        ],
      ),
    );

    final Widget constrained = maxWidth != null
        ? ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth!),
            child: inner,
          )
        : inner;

    final BorderSide side = useOnboardingStyle || (outlined && !selected)
        ? BorderSide(color: selected ? selBg : tokens.surfaceBorder)
        : BorderSide.none;

    final Widget surface = Material(
      color: bgColor,
      shape: RoundedRectangleBorder(borderRadius: radius, side: side),
      clipBehavior: Clip.antiAlias,
      child: !enabled || onTap == null
          ? constrained
          : InkWell(onTap: onTap, borderRadius: radius, child: constrained),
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

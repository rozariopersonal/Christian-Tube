import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

/// Unified chip-style button aligned with `VideoFeedScreen` filter pills.
///
/// Used across filter tabs, sort trigger, idle topic suggestions, section
/// actions (`See all`, `Play all`, `Select`), selection-mode actions
/// (`Play Now`, `Watch Later`, `Create Playlist`), and empty/error recovery.
class SearchChipButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final bool selected;
  final bool outlined;
  final bool enabled;
  final bool isLoading;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;

  const SearchChipButton({
    super.key,
    required this.label,
    this.icon,
    this.selected = false,
    this.outlined = false,
    this.enabled = true,
    this.isLoading = false,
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

    final content = AnimatedOpacity(
      duration: const Duration(milliseconds: 140),
      opacity: enabled ? 1.0 : 0.45,
      child: Container(
        constraints: const BoxConstraints(minHeight: 34),
        padding: padding,
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(8),
          border: outlined && !selected
              ? Border.all(color: tokens.surfaceBorder, width: 1)
              : null,
        ),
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
          ],
        ),
      ),
    );

    if (!enabled || onTap == null) {
      return Semantics(
        button: true,
        enabled: enabled,
        label: label,
        child: content,
      );
    }

    return Material(
      color: bgColor.withValues(alpha: 0),
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: content,
      ),
    );
  }
}

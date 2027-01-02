import 'dart:ui';
import 'package:flutter/material.dart';

import '../theme/app_tokens.dart';
import 'adaptivity.dart';
import 'content_width.dart';

/// Unified modal sheet shell adhering to the repository's Responsive & Adaptive
/// UI standard and M3 token system.
///
/// Features:
/// - Bottom-anchored on `compact` (`<600dp`), centered floating modal on `medium`+ (`>=600dp`).
/// - Clamped width (max 640dp on tablets/desktop, 100% on phones).
/// - Clamped height (max [maxHeightFactor] of screen height, default 88% compact / 85% medium+).
/// - Automatic keyboard avoidance via [AnimatedPadding].
/// - Opaque `tokens.surface` default (opt-in frosted `glass`), `24dp` radius, and `32×4` drag handle.
class AdaptiveSheetFrame extends StatelessWidget {
  final Widget child;
  final Widget? header;
  final double maxHeightFactor;
  final double maxWidth;
  final bool showDragHandle;
  final EdgeInsetsGeometry contentPadding;
  final Color? backgroundColor;
  final bool glass;

  const AdaptiveSheetFrame({
    super.key,
    required this.child,
    this.header,
    this.maxHeightFactor = 0.88,
    this.maxWidth = kSheetMaxWidth,
    this.showDragHandle = true,
    this.contentPadding = EdgeInsets.zero,
    this.backgroundColor,
    this.glass = false,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final isDark = context.isDark;
    final isCompact = ScreenClass.of(context).isCompact;
    final screenHeight = MediaQuery.sizeOf(context).height;
    final keyboardInset = MediaQuery.viewInsetsOf(context).bottom;
    final effectiveHeightFactor = isCompact ? maxHeightFactor : (maxHeightFactor > 0.85 ? 0.85 : maxHeightFactor);
    final effectiveRadius = isCompact
        ? const BorderRadius.vertical(top: Radius.circular(24))
        : BorderRadius.circular(24);

    final sheetBg = backgroundColor ??
        (glass
            ? (isDark
                ? tokens.surface.withValues(alpha: 0.86)
                : tokens.surface.withValues(alpha: 0.88))
            : tokens.surface);

    final innerContent = SafeArea(
      top: false,
      child: Padding(
        padding: contentPadding,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (showDragHandle && isCompact)
              Center(
                child: Container(
                  width: 32,
                  height: 4,
                  margin: const EdgeInsets.only(top: 12, bottom: 8),
                  decoration: BoxDecoration(
                    color: tokens.surfaceBorderStrong,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
            if (header != null) header!,
            Flexible(child: child),
          ],
        ),
      ),
    );

    return Align(
      alignment: isCompact ? Alignment.bottomCenter : Alignment.center,
      heightFactor: 1.0,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: maxWidth,
          maxHeight: screenHeight * effectiveHeightFactor,
        ),
        child: AnimatedPadding(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          padding: EdgeInsets.only(bottom: keyboardInset),
          child: Container(
            decoration: BoxDecoration(
              color: sheetBg,
              borderRadius: effectiveRadius,
              border: isCompact
                  ? Border(
                      top: BorderSide(color: tokens.surfaceBorder, width: 1.0),
                      left: BorderSide(color: tokens.surfaceBorder, width: 0.5),
                      right: BorderSide(color: tokens.surfaceBorder, width: 0.5),
                    )
                  : Border.all(color: tokens.surfaceBorder, width: 1.0),
              boxShadow: [
                BoxShadow(
                  color: tokens.scrim
                      .withValues(alpha: isDark ? 0.40 : 0.12),
                  blurRadius: 24,
                  offset: isCompact ? const Offset(0, -6) : const Offset(0, 12),
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: effectiveRadius,
              child: glass
                  ? BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 16.0, sigmaY: 16.0),
                      child: innerContent,
                    )
                  : innerContent,
            ),
          ),
        ),
      ),
    );
  }
}

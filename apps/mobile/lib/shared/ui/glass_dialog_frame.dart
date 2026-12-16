import 'dart:ui';

import 'package:flutter/material.dart';

import '../../core/dimens.dart';
import '../../core/theme/app_tokens.dart';

/// Shared frosted dialog surface used by update and Ask AI dialogs.
class GlassDialogFrame extends StatelessWidget {
  const GlassDialogFrame({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    const radius = BorderRadius.all(Radius.circular(24));
    return Dialog(
      backgroundColor: tokens.surface.withValues(alpha: 0),
      elevation: 0,
      insetPadding: const EdgeInsets.symmetric(horizontal: AppDimens.lg, vertical: AppDimens.xl),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 380),
        child: ClipRRect(
          borderRadius: radius,
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: tokens.surface.withValues(alpha: tokens.isDark ? 0.80 : 0.86),
                borderRadius: radius,
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';

enum RoundedActionVariant { primary, secondary, text, icon }

/// Theme-aware pill actions with Material interaction and focus semantics.
class RoundedActionButton extends StatelessWidget {
  const RoundedActionButton({
    super.key,
    required this.variant,
    required this.onPressed,
    required this.child,
    this.loading = false,
    this.tooltip,
  });

  final RoundedActionVariant variant;
  final VoidCallback? onPressed;
  final Widget child;
  final bool loading;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final scheme = Theme.of(context).colorScheme;
    final primary = variant == RoundedActionVariant.primary;
    final style = ButtonStyle(
      shape: const WidgetStatePropertyAll(StadiumBorder()),
      minimumSize: const WidgetStatePropertyAll(
        Size(0, AppDimens.minTouchTarget),
      ),
      padding: const WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: AppDimens.lg, vertical: AppDimens.md),
      ),
      foregroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled) && !loading
            ? tokens.onSurfaceDisabled
            : primary
                ? scheme.onPrimary
                : variant == RoundedActionVariant.text
                    ? context.primary
                    : tokens.onSurface,
      ),
      backgroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled) && !loading
            ? tokens.surfaceVariant
            : primary
                ? context.primary
                : variant == RoundedActionVariant.secondary
                    ? tokens.surfaceVariant
                    : null,
      ),
      side: WidgetStatePropertyAll(
        variant == RoundedActionVariant.secondary
            ? BorderSide(color: tokens.surfaceBorder)
            : BorderSide.none,
      ),
    );
    final action = loading ? null : onPressed;
    final content = loading
        ? SizedBox.square(
            dimension: 20,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              color: primary ? scheme.onPrimary : context.primary,
            ),
          )
        : child;
    final button = switch (variant) {
      RoundedActionVariant.primary => FilledButton(
          style: style,
          onPressed: action,
          child: content,
        ),
      RoundedActionVariant.secondary => OutlinedButton(
          style: style,
          onPressed: action,
          child: content,
        ),
      RoundedActionVariant.text => TextButton(
          style: style,
          onPressed: action,
          child: content,
        ),
      RoundedActionVariant.icon => IconButton(
          style: style.copyWith(
            padding: const WidgetStatePropertyAll(EdgeInsets.all(AppDimens.sm)),
            minimumSize: const WidgetStatePropertyAll(
              Size.square(AppDimens.minTouchTarget),
            ),
          ),
          tooltip: tooltip,
          onPressed: action,
          icon: content,
        ),
    };
    return button;
  }
}

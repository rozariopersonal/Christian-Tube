import 'package:flutter/material.dart';
import '../../core/theme/app_tokens.dart';

/// Semantic toast variants mirroring Web `CaToastVariant`.
enum AppToastVariant { neutral, success, warning, error }

/// Cross-platform toast notification matching Web `ca-toast-host`:
/// - `surfaceElevated` card, `1px surfaceBorder`, `3px` start status bar,
///   `radius: 12`, `20px` status icon, optional action button, close button.
/// - Duration defaults to `4s` (`6s` when an action is provided).
class AppToast {
  AppToast._();

  static void show(
    BuildContext context,
    String message, {
    AppToastVariant variant = AppToastVariant.neutral,
    String? actionLabel,
    VoidCallback? onAction,
    Duration? duration,
  }) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    final tokens = context.tokens;
    final resolvedDuration = duration ??
        (actionLabel != null
            ? const Duration(seconds: 6)
            : const Duration(seconds: 4));

    final (Color barColor, Color iconColor, IconData icon) = switch (variant) {
      AppToastVariant.neutral => (
          tokens.accent,
          tokens.accentText,
          Icons.info_outline_rounded,
        ),
      AppToastVariant.success => (
          tokens.success,
          tokens.success,
          Icons.check_circle_outline_rounded,
        ),
      AppToastVariant.warning => (
          tokens.warning,
          tokens.warning,
          Icons.warning_amber_rounded,
        ),
      AppToastVariant.error => (
          tokens.error,
          tokens.error,
          Icons.error_outline_rounded,
        ),
    };

    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        duration: resolvedDuration,
        behavior: SnackBarBehavior.floating,
        backgroundColor: Colors.transparent,
        elevation: 0,
        padding: EdgeInsets.zero,
        content: Container(
          constraints: const BoxConstraints(maxWidth: 420),
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: tokens.surfaceElevated,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(width: 3, color: barColor),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    child: Row(
                      children: [
                        Icon(icon, size: 20, color: iconColor),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            message,
                            style: TextStyle(
                              color: tokens.onSurface,
                              fontSize: 14,
                              height: 1.35,
                            ),
                          ),
                        ),
                        if (actionLabel != null) ...[
                          const SizedBox(width: 6),
                          TextButton(
                            onPressed: () {
                              messenger.hideCurrentSnackBar();
                              onAction?.call();
                            },
                            child: Text(actionLabel),
                          ),
                        ],
                        IconButton(
                          tooltip: 'Dismiss',
                          icon: Icon(
                            Icons.close_rounded,
                            size: 18,
                            color: tokens.onSurfaceMuted,
                          ),
                          visualDensity: VisualDensity.compact,
                          onPressed: () => messenger.hideCurrentSnackBar(),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

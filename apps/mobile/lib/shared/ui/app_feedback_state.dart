import 'package:flutter/material.dart';

import '../../core/dimens.dart';

enum AppFeedbackKind { empty, error, offline, success }

/// A status message is announced separately from its actionable controls.
/// Routes decide when a state is blocking and what recovery action is valid.
class AppFeedbackState extends StatelessWidget {
  const AppFeedbackState({
    super.key,
    this.kind = AppFeedbackKind.empty,
    this.icon,
    required this.title,
    this.description,
    this.action,
  });

  final AppFeedbackKind kind;
  final IconData? icon;
  final String title;
  final String? description;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (glyph, foreground, background) = switch (kind) {
      AppFeedbackKind.empty => (
        Icons.inbox_outlined,
        colors.onSurfaceVariant,
        colors.surfaceContainerHighest,
      ),
      AppFeedbackKind.error => (
        Icons.error_outline_rounded,
        colors.onErrorContainer,
        colors.errorContainer,
      ),
      AppFeedbackKind.offline => (
        Icons.cloud_off_outlined,
        colors.onSurfaceVariant,
        colors.surfaceContainerHighest,
      ),
      AppFeedbackKind.success => (
        Icons.check_circle_outline_rounded,
        colors.onPrimaryContainer,
        colors.primaryContainer,
      ),
    };

    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppDimens.lg),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Semantics(
                container: true,
                liveRegion: true,
                label: [title, if (description != null) description!].join(' '),
                excludeSemantics: true,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircleAvatar(
                      radius: 28,
                      backgroundColor: background,
                      foregroundColor: foreground,
                      child: Icon(icon ?? glyph, size: 28),
                    ),
                    const SizedBox(height: AppDimens.md),
                    Text(
                      title,
                      textAlign: TextAlign.center,
                      style: theme.textTheme.titleMedium,
                    ),
                    if (description != null) ...[
                      const SizedBox(height: AppDimens.xs),
                      Text(
                        description!,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (action != null) ...[
                const SizedBox(height: AppDimens.md),
                action!,
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class AppFeedbackRetry extends StatelessWidget {
  const AppFeedbackRetry({super.key, required this.onPressed});
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => FilledButton.tonalIcon(
    onPressed: onPressed,
    icon: const Icon(Icons.refresh_rounded),
    label: const Text('Retry'),
  );
}

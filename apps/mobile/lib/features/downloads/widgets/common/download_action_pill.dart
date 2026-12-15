import 'package:flutter/material.dart';
import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';

/// Unified, touch-safe action pill for download items across all states:
/// online-only, protected default, bundle-covered, downloading (determinate or
/// indeterminate), installed (with optional re-sync + remove), and available.
class DownloadActionPill extends StatelessWidget {
  final bool isInstalled;
  final bool isDownloading;
  final double progress;
  final bool isIndeterminate;
  final bool isProtected;
  final bool isOnlineOnly;
  final bool isCoveredByBundle;
  final VoidCallback? onDownload;
  final VoidCallback? onDelete;
  final VoidCallback? onResync;
  final String downloadLabel;

  const DownloadActionPill({
    super.key,
    required this.isInstalled,
    required this.isDownloading,
    this.progress = 0.0,
    this.isIndeterminate = false,
    this.isProtected = false,
    this.isOnlineOnly = false,
    this.isCoveredByBundle = false,
    this.onDownload,
    this.onDelete,
    this.onResync,
    this.downloadLabel = 'Get',
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    if (isOnlineOnly) {
      return _StatusPill(
        label: 'Online Only',
        backgroundColor: tokens.surfaceVariant,
        borderColor: tokens.surfaceBorder,
        textColor: tokens.onSurfaceMuted,
        textStyle: textTheme.labelLarge,
      );
    }

    if (isDownloading) {
      if (isIndeterminate) {
        return _StatusPill(
          label: 'Saving…',
          backgroundColor: tokens.accent.withValues(alpha: 0.14),
          borderColor: tokens.accent.withValues(alpha: 0.4),
          textColor: tokens.accent,
          textStyle: textTheme.labelLarge,
        );
      }

      final clamped = progress.clamp(0.0, 1.0);
      final percentText = '${(clamped * 100).round()}%';

      return ClipRRect(
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(AppDimens.radiusPill),
            border: Border.all(color: tokens.accent.withValues(alpha: 0.4)),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 68),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Positioned.fill(
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: FractionallySizedBox(
                      widthFactor: clamped,
                      heightFactor: 1.0,
                      child: ColoredBox(
                        color: tokens.accent.withValues(alpha: 0.26),
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppDimens.md,
                    vertical: AppDimens.sm,
                  ),
                  child: Text(
                    percentText,
                    style: textTheme.labelLarge?.copyWith(
                      color: tokens.accent,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (isProtected && isInstalled) {
      return _StatusPill(
        label: 'Default',
        backgroundColor: tokens.accent.withValues(alpha: 0.12),
        borderColor: tokens.accent.withValues(alpha: 0.35),
        textColor: tokens.accent,
        textStyle: textTheme.labelLarge,
      );
    }

    if (isCoveredByBundle) {
      return _StatusPill(
        label: 'In Bundle ✓',
        backgroundColor: tokens.accent.withValues(alpha: 0.12),
        borderColor: tokens.accent.withValues(alpha: 0.35),
        textColor: tokens.accent,
        textStyle: textTheme.labelLarge,
      );
    }

    if (isInstalled) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (onResync != null)
            OutlinedButton(
              onPressed: onResync,
              style: OutlinedButton.styleFrom(
                shape: const StadiumBorder(),
                side: BorderSide(color: tokens.accent.withValues(alpha: 0.5)),
                foregroundColor: tokens.accent,
                padding: const EdgeInsets.symmetric(
                  horizontal: AppDimens.md,
                  vertical: AppDimens.xs,
                ),
                tapTargetSize: MaterialTapTargetSize.padded,
              ),
              child: const Text('Re-sync'),
            )
          else
            _StatusPill(
              label: 'Saved ✓',
              backgroundColor: tokens.accent.withValues(alpha: 0.12),
              borderColor: tokens.accent.withValues(alpha: 0.35),
              textColor: tokens.accent,
              textStyle: textTheme.labelLarge,
            ),
          const SizedBox(width: AppDimens.xs),
          IconButton(
            icon: Icon(Icons.delete_outline, color: tokens.onSurfaceMuted),
            tooltip: 'Remove from device',
            onPressed: onDelete,
          ),
        ],
      );
    }

    return FilledButton(
      onPressed: onDownload,
      style: FilledButton.styleFrom(
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(
          horizontal: AppDimens.lg,
          vertical: AppDimens.sm,
        ),
        tapTargetSize: MaterialTapTargetSize.padded,
      ),
      child: Text(downloadLabel),
    );
  }
}

class _StatusPill extends StatelessWidget {
  final String label;
  final Color backgroundColor;
  final Color borderColor;
  final Color textColor;
  final TextStyle? textStyle;

  const _StatusPill({
    required this.label,
    required this.backgroundColor,
    required this.borderColor,
    required this.textColor,
    required this.textStyle,
  });

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        border: Border.all(color: borderColor),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppDimens.md,
          vertical: AppDimens.xs + 2,
        ),
        child: Text(
          label,
          style: textStyle?.copyWith(
            color: textColor,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}

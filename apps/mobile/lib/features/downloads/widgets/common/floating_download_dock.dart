import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';

/// Sleek floating bottom pill showing active download progress and jumping to
/// the active download's category when tapped.
class FloatingDownloadDock extends StatelessWidget {
  final DownloadsController controller;
  final ValueChanged<DownloadCategory>? onJumpToCategory;

  const FloatingDownloadDock({
    super.key,
    required this.controller,
    this.onJumpToCategory,
  });

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.viewInsetsOf(context).bottom > 0) {
      return const SizedBox.shrink();
    }

    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        if (!controller.isAnyDownloading) {
          return const SizedBox.shrink();
        }

        final isIndeterminate = controller.isOverallProgressIndeterminate;
        final progress = controller.overallDownloadProgress.clamp(0.0, 1.0);
        final statusText =
            isIndeterminate ? 'Saving…' : '${(progress * 100).round()}%';

        return Center(
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Material(
              color: tokens.surfaceElevated,
              elevation: 4,
              shadowColor: tokens.scrim.withValues(alpha: 0.24),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                side: BorderSide(color: tokens.surfaceBorder),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () =>
                    onJumpToCategory?.call(controller.firstActiveCategory),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                    minHeight: AppDimens.minTouchTarget,
                  ),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppDimens.lg,
                      vertical: AppDimens.md,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(
                              Icons.downloading_rounded,
                              size: 18,
                              color: colorScheme.primary,
                            ),
                            const SizedBox(width: AppDimens.sm),
                            Expanded(
                              child: Text(
                                controller.activeDownloadsSummary,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: textTheme.bodyMedium?.copyWith(
                                  color: tokens.onSurface,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            const SizedBox(width: AppDimens.sm),
                            Text(
                              statusText,
                              style: textTheme.bodyMedium?.copyWith(
                                color: colorScheme.primary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppDimens.sm),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(AppDimens.xs),
                          child: LinearProgressIndicator(
                            value: isIndeterminate ? null : progress,
                            minHeight: 4,
                            backgroundColor: tokens.surfaceBorder,
                            valueColor: AlwaysStoppedAnimation<Color>(
                              colorScheme.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../../models/downloads_state.dart';
import '../common/download_action_pill.dart';
import '../common/download_confirm_dialog.dart';
import '../common/download_empty_state.dart';
import '../common/responsive_download_grid.dart';
import '../common/storage_donut_card.dart';

/// Category view displaying downloaded offline audio sermon series and tracks.
class AudioCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const AudioCategoryView({
    super.key,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final colorScheme = Theme.of(context).colorScheme;

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final series = controller.filteredAudio;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: AppDimens.sm,
              runSpacing: AppDimens.xs,
              children: [
                Text(
                  'Downloaded Audio Series (${series.length})',
                  style: textTheme.titleSmall?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (series.isNotEmpty)
                  TextButton(
                    onPressed: () async {
                      final confirmed = await showDownloadConfirmDialog(
                        context,
                        title: 'Clear All Audio?',
                        message:
                            'This will remove all downloaded audio series and tracks from your device.',
                        confirmLabel: 'Clear All',
                      );
                      if (confirmed) {
                        await controller.clearAllAudio();
                      }
                    },
                    style: TextButton.styleFrom(
                      foregroundColor: colorScheme.error,
                      tapTargetSize: MaterialTapTargetSize.padded,
                    ),
                    child: const Text('Clear All Audio'),
                  ),
              ],
            ),
            const SizedBox(height: AppDimens.md),
            ResponsiveDownloadGrid<AudioDownloadedSeriesItem>(
              items: series,
              emptyWidget: const DownloadEmptyState(
                icon: Icons.headphones_rounded,
                title: 'No Audio Downloads Yet',
                subtitle:
                    'Download tracks or full sermon series from the Audio tab to listen offline.',
              ),
              itemBuilder: (context, item, _) => AudioSeriesDownloadCard(
                series: item,
                controller: controller,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Card representing a downloaded audio series on disk.
///
/// Exported publicly so Global Search can reuse the exact same card.
class AudioSeriesDownloadCard extends StatelessWidget {
  final AudioDownloadedSeriesItem series;
  final DownloadsController controller;

  const AudioSeriesDownloadCard({
    super.key,
    required this.series,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.audio, context);

    return Container(
      padding: const EdgeInsets.all(AppDimens.md),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: categoryColor.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                ),
                alignment: Alignment.center,
                child: Icon(
                  Icons.headphones_rounded,
                  color: categoryColor,
                  size: 24,
                ),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      series.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleSmall?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppDimens.xs),
                    Text(
                      '${series.trackCount} tracks • ${series.sizeFormatted}',
                      style: textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppDimens.md),
          Align(
            alignment: Alignment.centerRight,
            child: DownloadActionPill(
              isInstalled: true,
              isDownloading: false,
              onDownload: () {},
              onDelete: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove ${series.title}?',
                  message:
                      'All ${series.trackCount} offline audio tracks in this series will be deleted.',
                );
                if (confirmed) {
                  await controller.deleteAudioSeries(series.seriesId);
                }
              },
            ),
          ),
        ],
      ),
    );
  }
}

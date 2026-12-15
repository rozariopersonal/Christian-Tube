import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../common/download_action_pill.dart';
import '../common/download_confirm_dialog.dart';
import '../common/storage_donut_card.dart';

/// Category view for managing the unified offline Songbook & Hymns package.
class SongsCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const SongsCategoryView({
    super.key,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    return SongbookDownloadCard(controller: controller);
  }
}

/// Unified card for the multilingual offline Songbook & Hymns SQLite package.
///
/// Exported publicly so Global Search can reuse the exact same card.
class SongbookDownloadCard extends StatelessWidget {
  final DownloadsController controller;

  const SongbookDownloadCard({
    super.key,
    required this.controller,
  });

  static const List<String> _languages = [
    'English',
    'Tamil',
    'Malayalam',
  ];

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.songs, context);

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final state = controller.state;
        final sizeLabel = state.songsInstalled && state.storage.songsBytes > 0
            ? state.storage.songsFormatted
            : '~8.2 MB';

        return Container(
          padding: const EdgeInsets.all(AppDimens.lg),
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
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: categoryColor.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                    ),
                    alignment: Alignment.center,
                    child: Icon(
                      Icons.music_note_rounded,
                      color: categoryColor,
                      size: 26,
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'Offline Songbook & Hymns',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleMedium?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs),
                        Text(
                          'English, Tamil & Malayalam collections with instant offline FTS5 lyric search.',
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
              Wrap(
                spacing: AppDimens.sm,
                runSpacing: AppDimens.xs,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  for (final lang in _languages)
                    _TagChip(
                      label: lang,
                      backgroundColor: tokens.surfaceVariant,
                      borderColor: tokens.surfaceBorder,
                      textColor: tokens.onSurfaceMuted,
                    ),
                  _TagChip(
                    label: sizeLabel,
                    backgroundColor: tokens.accent.withValues(alpha: 0.1),
                    borderColor: tokens.accent.withValues(alpha: 0.3),
                    textColor: tokens.accent,
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.lg),
              Align(
                alignment: Alignment.centerRight,
                child: DownloadActionPill(
                  isInstalled: state.songsInstalled,
                  isDownloading: state.isSongsDownloading,
                  progress: state.songsProgress,
                  downloadLabel: 'Download Songbook',
                  onDownload: controller.downloadSongs,
                  onDelete: () async {
                    final confirmed = await showDownloadConfirmDialog(
                      context,
                      title: 'Remove Offline Songbook?',
                      message:
                          'The offline songbook database will be removed from your device. You can re-download it anytime.',
                    );
                    if (confirmed) {
                      await controller.deleteSongs();
                    }
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _TagChip extends StatelessWidget {
  final String label;
  final Color backgroundColor;
  final Color borderColor;
  final Color textColor;

  const _TagChip({
    required this.label,
    required this.backgroundColor,
    required this.borderColor,
    required this.textColor,
  });

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        border: Border.all(color: borderColor),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppDimens.sm,
          vertical: AppDimens.xs,
        ),
        child: Text(
          label,
          style: textTheme.labelMedium?.copyWith(
            color: textColor,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}

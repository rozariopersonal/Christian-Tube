import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../../models/storage_breakdown.dart';
import 'full_language_bundle_card.dart';
import 'storage_donut_card.dart';

/// Shared icon mapping for all download categories.
IconData downloadCategoryIcon(DownloadCategory category) {
  switch (category) {
    case DownloadCategory.overview:
      return Icons.dashboard_rounded;
    case DownloadCategory.bibles:
      return Icons.menu_book_rounded;
    case DownloadCategory.books:
      return Icons.auto_stories_rounded;
    case DownloadCategory.articles:
      return Icons.article_rounded;
    case DownloadCategory.dictionaries:
      return Icons.spellcheck_rounded;
    case DownloadCategory.fonts:
      return Icons.font_download_rounded;
    case DownloadCategory.audio:
      return Icons.headphones_rounded;
    case DownloadCategory.songs:
      return Icons.music_note_rounded;
  }
}

/// Concise live count/status summary for a download category.
String downloadCategorySummary(
  DownloadCategory category,
  DownloadsController controller,
) {
  final state = controller.state;
  final storage = state.storage;
  switch (category) {
    case DownloadCategory.overview:
      return 'Storage & packs';
    case DownloadCategory.bibles:
      final offlineTotal =
          state.bibles.where((b) => !b.isOnlineOnly).length;
      return '${storage.biblesCount} of $offlineTotal saved';
    case DownloadCategory.books:
      if (state.booksBundleInstalled) {
        return 'Full library saved';
      }
      if (state.books.isEmpty) {
        return '${storage.booksCount} saved';
      }
      return '${storage.booksCount} of ${state.books.length} saved';
    case DownloadCategory.articles:
      return '${storage.articlesCount} of ${DownloadsController.articlePackages.length} packs';
    case DownloadCategory.dictionaries:
      return '${storage.dictsCount} of ${state.dictionaries.length} saved';
    case DownloadCategory.fonts:
      return '${storage.fontsCount} of ${controller.allFonts.length} saved';
    case DownloadCategory.audio:
      return storage.audioSeriesCount == 1
          ? '1 series saved'
          : '${storage.audioSeriesCount} series saved';
    case DownloadCategory.songs:
      return storage.songsInstalled ? 'Package saved' : 'Not saved';
  }
}

/// Formatted storage size label for a category.
String downloadCategorySizeLabel(
  DownloadCategory category,
  DownloadsController controller,
) {
  final bytes = controller.storageBytesForCategory(category);
  return StorageBreakdown.formatBytes(bytes);
}

/// Compact-screen Bento Overview Hub displaying storage donut, 1-tap full
/// language bundle, and a 2-column Bento grid of all 7 categories (with the
/// 7th tile spanning full width to avoid an orphan gap).
class DownloadsBentoOverview extends StatelessWidget {
  final DownloadsController controller;
  final ValueChanged<DownloadCategory> onSelectCategory;
  final VoidCallback onOptimize;

  const DownloadsBentoOverview({
    super.key,
    required this.controller,
    required this.onSelectCategory,
    required this.onOptimize,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    const categories = DownloadCategory.browsingCategories;

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            StorageDonutCard(
              controller: controller,
              onOptimize: onOptimize,
            ),
            const SizedBox(height: AppDimens.md),
            FullLanguageBundleCard(controller: controller),
            const SizedBox(height: AppDimens.lg),
            Text(
              'Categories',
              style: textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppDimens.sm),
            for (var i = 0; i < categories.length; i += 2) ...[
              if (i > 0) const SizedBox(height: AppDimens.md),
              if (i + 1 < categories.length)
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: _BentoCategoryTile(
                          category: categories[i],
                          controller: controller,
                          onTap: () => onSelectCategory(categories[i]),
                        ),
                      ),
                      const SizedBox(width: AppDimens.md),
                      Expanded(
                        child: _BentoCategoryTile(
                          category: categories[i + 1],
                          controller: controller,
                          onTap: () => onSelectCategory(categories[i + 1]),
                        ),
                      ),
                    ],
                  ),
                )
              else
                _BentoCategoryTile(
                  category: categories[i],
                  controller: controller,
                  fullWidth: true,
                  onTap: () => onSelectCategory(categories[i]),
                ),
            ],
          ],
        );
      },
    );
  }
}

class _BentoCategoryTile extends StatelessWidget {
  final DownloadCategory category;
  final DownloadsController controller;
  final VoidCallback onTap;
  final bool fullWidth;

  const _BentoCategoryTile({
    required this.category,
    required this.controller,
    required this.onTap,
    this.fullWidth = false,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final catColor = downloadCategoryColor(category, context);
    final summary = downloadCategorySummary(category, controller);
    final bytes = controller.storageBytesForCategory(category);
    final sizeLabel = bytes > 0 ? StorageBreakdown.formatBytes(bytes) : null;

    final iconBadge = Container(
      padding: const EdgeInsets.all(AppDimens.sm),
      decoration: BoxDecoration(
        color: catColor.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
      ),
      child: Icon(
        downloadCategoryIcon(category),
        color: catColor,
        size: 22,
      ),
    );

    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusLg),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppDimens.md),
          child: fullWidth
              ? Row(
                  children: [
                    iconBadge,
                    const SizedBox(width: AppDimens.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            category.label,
                            style: textTheme.titleMedium?.copyWith(
                              color: tokens.onSurface,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: AppDimens.xs),
                          Text(
                            summary,
                            style: textTheme.bodyMedium?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (sizeLabel != null) ...[
                      const SizedBox(width: AppDimens.sm),
                      _SizeBadge(label: sizeLabel, color: catColor),
                    ],
                    const SizedBox(width: AppDimens.xs),
                    Icon(
                      Icons.chevron_right_rounded,
                      color: tokens.onSurfaceMuted,
                    ),
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        iconBadge,
                        if (sizeLabel != null)
                          Flexible(
                            child: _SizeBadge(label: sizeLabel, color: catColor),
                          ),
                      ],
                    ),
                    const SizedBox(height: AppDimens.md),
                    Text(
                      category.label,
                      style: textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppDimens.xs),
                    Text(
                      summary,
                      style: textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

class _SizeBadge extends StatelessWidget {
  final String label;
  final Color color;

  const _SizeBadge({
    required this.label,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimens.sm,
        vertical: AppDimens.xs,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      ),
      child: Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: textTheme.bodyMedium?.copyWith(
          color: color,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

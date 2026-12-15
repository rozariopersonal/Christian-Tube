import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/layout/content_width.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import 'downloads_bento_overview.dart';
import 'storage_donut_card.dart';

/// Horizontal scrollable category switcher strip used on compact drill-down
/// and medium screens.
class DownloadsCategoryStrip extends StatelessWidget {
  final List<DownloadCategory> categories;
  final DownloadCategory selected;
  final ValueChanged<DownloadCategory> onSelectCategory;

  const DownloadsCategoryStrip({
    super.key,
    required this.categories,
    required this.selected,
    required this.onSelectCategory,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimens.lg,
        vertical: AppDimens.sm,
      ),
      child: Row(
        children: [
          for (var i = 0; i < categories.length; i++) ...[
            if (i > 0) const SizedBox(width: AppDimens.sm),
            Builder(
              builder: (ctx) {
                final cat = categories[i];
                final isSelected = cat == selected;
                final catColor = downloadCategoryColor(cat, ctx);
                return ChoiceChip(
                  avatar: Icon(
                    downloadCategoryIcon(cat),
                    size: 16,
                    color: isSelected ? catColor : tokens.onSurfaceMuted,
                  ),
                  label: Text(cat.label),
                  selected: isSelected,
                  showCheckmark: false,
                  onSelected: (_) => onSelectCategory(cat),
                  selectedColor: catColor.withValues(alpha: 0.16),
                  backgroundColor: tokens.surfaceVariant,
                  side: BorderSide(
                    color: isSelected ? catColor : tokens.surfaceBorder,
                  ),
                  labelStyle: textTheme.bodyMedium?.copyWith(
                    color: isSelected ? catColor : tokens.onSurface,
                    fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }
}

/// 240px left rail for `ScreenClass.expanded`, showing the vertical storage
/// donut and all 7 browsing categories with live counts and sizes.
class DownloadsExpandedRail extends StatelessWidget {
  final DownloadsController controller;
  final DownloadCategory selectedCategory;
  final ValueChanged<DownloadCategory> onSelectCategory;
  final VoidCallback onOptimize;

  const DownloadsExpandedRail({
    super.key,
    required this.controller,
    required this.selectedCategory,
    required this.onSelectCategory,
    required this.onOptimize,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;

    return SizedBox(
      width: 240,
      child: SingleChildScrollView(
        padding: const EdgeInsets.only(bottom: 88),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            StorageDonutCard(
              controller: controller,
              vertical: true,
              onOptimize: onOptimize,
            ),
            const SizedBox(height: AppDimens.md),
            ListenableBuilder(
              listenable: controller,
              builder: (context, _) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final cat in DownloadCategory.browsingCategories)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppDimens.xs),
                        child: _ExpandedRailItem(
                          category: cat,
                          selected: cat == selectedCategory,
                          summary: downloadCategorySummary(cat, controller),
                          sizeLabel: downloadCategorySizeLabel(cat, controller),
                          onTap: () => onSelectCategory(cat),
                          tokens: tokens,
                          textTheme: textTheme,
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _ExpandedRailItem extends StatelessWidget {
  final DownloadCategory category;
  final bool selected;
  final String summary;
  final String sizeLabel;
  final VoidCallback onTap;
  final AppTokens tokens;
  final TextTheme textTheme;

  const _ExpandedRailItem({
    required this.category,
    required this.selected,
    required this.summary,
    required this.sizeLabel,
    required this.onTap,
    required this.tokens,
    required this.textTheme,
  });

  @override
  Widget build(BuildContext context) {
    final catColor = downloadCategoryColor(category, context);
    return Material(
      color: selected ? catColor.withValues(alpha: 0.14) : tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
        side: BorderSide(
          color: selected ? catColor : tokens.surfaceBorder,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppDimens.md,
            vertical: AppDimens.sm,
          ),
          child: Row(
            children: [
              Icon(
                downloadCategoryIcon(category),
                size: 20,
                color: selected ? catColor : tokens.onSurfaceMuted,
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      category.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodyMedium?.copyWith(
                        color: selected ? catColor : tokens.onSurface,
                        fontWeight:
                            selected ? FontWeight.w700 : FontWeight.w600,
                      ),
                    ),
                    Text(
                      '$summary • $sizeLabel',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Informational scaffold shown on Web where offline downloads are not used.
class DownloadsWebInfoScaffold extends StatelessWidget {
  const DownloadsWebInfoScaffold({super.key});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        backgroundColor: tokens.background,
        elevation: 0,
        automaticallyImplyLeading: false,
        title: Text(
          'Offline Library',
          style: textTheme.titleLarge?.copyWith(
            color: tokens.onSurface,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: Center(
        child: MaxWidthBox(
          padding: const EdgeInsets.all(AppDimens.xl),
          child: Container(
            padding: const EdgeInsets.all(AppDimens.xl),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(AppDimens.radiusLg),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.cloud_done_rounded,
                  size: 48,
                  color: colorScheme.primary,
                ),
                const SizedBox(height: AppDimens.md),
                Text(
                  'Live Streaming Active on Web',
                  textAlign: TextAlign.center,
                  style: textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: AppDimens.sm),
                Text(
                  'Bibles, books, dictionaries, songs, and audio stream '
                  'directly in your browser without local storage downloads.',
                  textAlign: TextAlign.center,
                  style: textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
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

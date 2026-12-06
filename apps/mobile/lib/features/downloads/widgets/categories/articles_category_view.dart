import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../../models/downloads_state.dart';
import '../../services/download_filter_helper.dart';
import '../common/category_language_bar.dart';
import '../common/download_action_pill.dart';
import '../common/download_confirm_dialog.dart';
import '../common/download_empty_state.dart';
import '../common/responsive_download_grid.dart';
import '../common/storage_donut_card.dart';

/// Articles category view with language filter & batch bar and responsive grid
/// of offline topical article language packs.
class ArticlesCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const ArticlesCategoryView({
    super.key,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final selectedLang =
            controller.languageFilterFor(DownloadCategory.articles);
        final savedOnly = controller.isSavedOnlyFor(DownloadCategory.articles);
        const packages = DownloadsController.articlePackages;
        final languages = packages.map((p) => p.languageName).toList();

        final matchingPacks = packages
            .where((p) =>
                DownloadFilterHelper.matchesLanguageFilter(p.code, selectedLang))
            .toList();
        final installedCount = matchingPacks
            .where((p) => controller.isArticleLanguageInstalled(p.code))
            .length;
        final isBatchDownloading = matchingPacks
            .any((p) => controller.isArticleLanguageDownloading(p.code));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            CategoryLanguageBar(
              categoryLabel: 'Articles',
              languages: languages,
              selectedLanguage: selectedLang,
              onLanguageSelected: (lang) => controller
                  .setCategoryLanguageFilter(DownloadCategory.articles, lang),
              showSavedOnly: savedOnly,
              onSavedToggleChanged: (saved) => controller
                  .setCategorySavedOnly(DownloadCategory.articles, saved),
              installedCount: installedCount,
              totalCount: matchingPacks.length,
              isBatchDownloading: isBatchDownloading,
              canRemove: installedCount > 0,
              onDownloadBatch: () =>
                  controller.downloadArticlesForLanguage(selectedLang),
              onRemoveLanguage: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove $selectedLang Articles?',
                  message:
                      'This removes $installedCount downloaded $selectedLang '
                      'article pack(s) from this device.',
                );
                if (confirmed) {
                  await controller.removeArticlesForLanguage(selectedLang);
                }
              },
            ),
            const SizedBox(height: AppDimens.lg),
            ResponsiveDownloadGrid<ArticleLanguagePack>(
              items: controller.filteredArticles,
              emptyWidget: DownloadEmptyState(
                title: 'No Article Packs Found',
                subtitle: 'Try adjusting your language filter or search query.',
                onResetFilters: () =>
                    controller.resetCategoryFilters(DownloadCategory.articles),
              ),
              itemBuilder: (context, pack, _) => ArticlePackCard(
                pack: pack,
                controller: controller,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Reusable offline article language pack card, shared with Global Search.
class ArticlePackCard extends StatelessWidget {
  final ArticleLanguagePack pack;
  final DownloadsController controller;

  const ArticlePackCard({
    super.key,
    required this.pack,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.articles, context);

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final isInstalled = controller.isArticleLanguageInstalled(pack.code);
        final isDownloading =
            controller.isArticleLanguageDownloading(pack.code);
        final progress = controller.getArticleLanguageProgress(pack.code);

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
                      border: Border.all(
                        color: categoryColor.withValues(alpha: 0.3),
                      ),
                    ),
                    child: Icon(
                      Icons.article_outlined,
                      color: categoryColor,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          pack.languageName,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs / 2),
                        Text(
                          '${pack.nativeName} • ${pack.sizeDisplay}',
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
              const SizedBox(height: AppDimens.sm),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: AppDimens.sm,
                runSpacing: AppDimens.sm,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                      border: Border.all(color: tokens.surfaceBorder),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppDimens.sm + 2,
                        vertical: AppDimens.xs,
                      ),
                      child: Text(
                        '${pack.articleCount} articles',
                        style: textTheme.labelLarge?.copyWith(
                          color: tokens.onSurfaceMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  DownloadActionPill(
                    isInstalled: isInstalled,
                    isDownloading: isDownloading,
                    progress: progress,
                    onDownload: () =>
                        controller.downloadArticlesLanguage(pack.code),
                    onDelete: () async {
                      final confirmed = await showDownloadConfirmDialog(
                        context,
                        title: 'Remove ${pack.languageName} Articles?',
                        message:
                            'This deletes ${pack.articleCount} offline '
                            '${pack.languageName} articles (${pack.sizeDisplay}) '
                            'from your device.',
                      );
                      if (confirmed) {
                        await controller.deleteArticlesLanguage(pack.code);
                      }
                    },
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

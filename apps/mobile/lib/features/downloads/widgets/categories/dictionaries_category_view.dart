import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../../dictionary/services/dictionary_download_manager.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../../services/download_filter_helper.dart';
import '../../services/download_language_resolver.dart';
import '../common/category_language_bar.dart';
import '../common/download_action_pill.dart';
import '../common/download_confirm_dialog.dart';
import '../common/download_empty_state.dart';
import '../common/responsive_download_grid.dart';
import '../common/storage_donut_card.dart';

/// Dictionaries category view with language filter (including `'Biblical'`)
/// and responsive grid of offline lexicon/dictionary cards.
class DictionariesCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const DictionariesCategoryView({
    super.key,
    required this.controller,
  });

  List<String> _availableLanguages(List<DictionaryMeta> dicts) {
    final found = <String>{'Biblical'};
    for (final d in dicts) {
      final display = DownloadLanguageResolver.displayName(d.languageCode);
      if (display.isNotEmpty && display != 'All') {
        found.add(display);
      }
    }
    found.remove('Biblical');
    return ['Biblical', ...found.toList()..sort()];
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final state = controller.state;
        final selectedLang =
            controller.languageFilterFor(DownloadCategory.dictionaries);
        final savedOnly =
            controller.isSavedOnlyFor(DownloadCategory.dictionaries);
        final languages = _availableLanguages(state.dictionaries);

        final matchingDicts = state.dictionaries
            .where((d) => DownloadFilterHelper.matchesLanguageFilter(
                  d.languageCode,
                  selectedLang,
                  isBiblical: d.isBiblical,
                ))
            .toList();
        final installedCount = matchingDicts
            .where((d) => controller.isDictInstalled(d.id))
            .length;
        final isBatchDownloading = matchingDicts
            .any((d) => controller.isDictDownloading(d.id));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            CategoryLanguageBar(
              categoryLabel: 'Dictionaries',
              languages: languages,
              selectedLanguage: selectedLang,
              onLanguageSelected: (lang) =>
                  controller.setCategoryLanguageFilter(
                DownloadCategory.dictionaries,
                lang,
              ),
              showSavedOnly: savedOnly,
              onSavedToggleChanged: (saved) => controller
                  .setCategorySavedOnly(DownloadCategory.dictionaries, saved),
              installedCount: installedCount,
              totalCount: matchingDicts.length,
              isBatchDownloading: isBatchDownloading,
              canRemove: installedCount > 0,
              onDownloadBatch: () =>
                  controller.downloadDictionariesForLanguage(selectedLang),
              onRemoveLanguage: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove $selectedLang Dictionaries?',
                  message:
                      'This removes $installedCount downloaded $selectedLang '
                      'dictionaries from this device.',
                );
                if (confirmed) {
                  await controller
                      .removeDictionariesForLanguage(selectedLang);
                }
              },
            ),
            const SizedBox(height: AppDimens.lg),
            ResponsiveDownloadGrid<DictionaryMeta>(
              items: controller.filteredDictionaries,
              emptyWidget: DownloadEmptyState(
                title: 'No Dictionaries Found',
                subtitle: 'Try adjusting your language filter or search query.',
                onResetFilters: () => controller
                    .resetCategoryFilters(DownloadCategory.dictionaries),
              ),
              itemBuilder: (context, dict, _) => DictionaryDownloadCard(
                dict: dict,
                controller: controller,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Reusable dictionary download card, shared with Global Search.
class DictionaryDownloadCard extends StatelessWidget {
  final DictionaryMeta dict;
  final DownloadsController controller;

  const DictionaryDownloadCard({
    super.key,
    required this.dict,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.dictionaries, context);
    final badgeLabel = dict.isBiblical
        ? 'Biblical'
        : DownloadLanguageResolver.displayName(dict.languageCode);

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final isInstalled = controller.isDictInstalled(dict.id);
        final isDownloading = controller.isDictDownloading(dict.id);
        final progress = controller.getDictProgress(dict.id);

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
                      Icons.translate_rounded,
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
                          dict.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs / 2),
                        Text(
                          '${dict.language} • ${dict.sizeDisplay}',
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
              if (dict.description.trim().isNotEmpty) ...[
                const SizedBox(height: AppDimens.sm),
                Text(
                  dict.description,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
              const SizedBox(height: AppDimens.sm),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: AppDimens.sm,
                runSpacing: AppDimens.sm,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: dict.isBiblical
                          ? categoryColor.withValues(alpha: 0.12)
                          : tokens.surfaceVariant,
                      borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                      border: Border.all(
                        color: dict.isBiblical
                            ? categoryColor.withValues(alpha: 0.35)
                            : tokens.surfaceBorder,
                      ),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppDimens.sm + 2,
                        vertical: AppDimens.xs,
                      ),
                      child: Text(
                        badgeLabel,
                        style: textTheme.labelLarge?.copyWith(
                          color: dict.isBiblical
                              ? categoryColor
                              : tokens.onSurfaceMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  DownloadActionPill(
                    isInstalled: isInstalled,
                    isDownloading: isDownloading,
                    progress: progress,
                    onDownload: () => controller.downloadDictionary(dict.id),
                    onDelete: () async {
                      final confirmed = await showDownloadConfirmDialog(
                        context,
                        title: 'Remove ${dict.name}?',
                        message:
                            'This deletes the offline copy of ${dict.name} '
                            '(${dict.sizeDisplay}) from your device.',
                      );
                      if (confirmed) {
                        await controller.deleteDictionary(dict.id);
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

import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../../engines/scripture/models/bible_version_meta.dart';
import '../../../engines/scripture/services/bible_download_manager.dart';
import '../../../engines/scripture/widgets/bible_version_info_sheet.dart';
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

/// Bibles category view with Study Engine strip, language filter & batch bar,
/// and responsive grid of Bible translation cards.
class BiblesCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const BiblesCategoryView({super.key, required this.controller});

  List<String> _availableLanguages(List<BibleVersionMeta> bibles) {
    const preferredOrder = [
      'English',
      'Tamil',
      'Hindi',
      'Malayalam',
      'Telugu',
      'Kannada',
    ];
    final found = <String>{};
    for (final b in bibles) {
      final raw = b.languageCode.trim().isNotEmpty ? b.languageCode : b.language;
      final display = DownloadLanguageResolver.displayName(raw);
      if (display.isNotEmpty && display != 'All') {
        found.add(display);
      }
    }
    final ordered = <String>[
      for (final p in preferredOrder)
        if (found.remove(p)) p,
      ...found.toList()..sort(),
    ];
    return ordered;
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final state = controller.state;
        final selectedLang =
            controller.languageFilterFor(DownloadCategory.bibles);
        final savedOnly = controller.isSavedOnlyFor(DownloadCategory.bibles);
        final languages = _availableLanguages(state.bibles);

        final matchingOffline = state.bibles.where((b) {
          if (b.isOnlineOnly) return false;
          return DownloadFilterHelper.matchesLanguageFilter(b.languageCode, selectedLang) ||
              DownloadFilterHelper.matchesLanguageFilter(b.language, selectedLang);
        }).toList();

        final installedCount =
            matchingOffline.where((b) => controller.isBibleInstalled(b.id)).length;
        final deletableCount = matchingOffline
            .where((b) =>
                controller.isBibleInstalled(b.id) &&
                b.id.toUpperCase() != BibleDownloadManager.defaultVersionId.toUpperCase())
            .length;
        final isBatchDownloading =
            matchingOffline.any((b) => controller.isBibleDownloading(b.id));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _StudyEngineStrip(controller: controller),
            const SizedBox(height: AppDimens.lg),
            CategoryLanguageBar(
              categoryLabel: 'Bibles',
              languages: languages,
              selectedLanguage: selectedLang,
              onLanguageSelected: (lang) =>
                  controller.setCategoryLanguageFilter(DownloadCategory.bibles, lang),
              showSavedOnly: savedOnly,
              onSavedToggleChanged: (saved) =>
                  controller.setCategorySavedOnly(DownloadCategory.bibles, saved),
              installedCount: installedCount,
              totalCount: matchingOffline.length,
              isBatchDownloading: isBatchDownloading,
              canRemove: deletableCount > 0,
              onDownloadBatch: () => controller.downloadBiblesForLanguage(selectedLang),
              onRemoveLanguage: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove $selectedLang Bibles?',
                  message:
                      'This removes $deletableCount downloaded $selectedLang '
                      'Bible translation(s) from this device. The default '
                      'translation is always kept.',
                );
                if (confirmed) await controller.removeBiblesForLanguage(selectedLang);
              },
            ),
            const SizedBox(height: AppDimens.lg),
            ResponsiveDownloadGrid<BibleVersionMeta>(
              items: controller.filteredBibles,
              emptyWidget: DownloadEmptyState(
                title: 'No Bibles Found',
                subtitle: 'Try adjusting your language filter or search query.',
                onResetFilters: () => controller.resetCategoryFilters(DownloadCategory.bibles),
              ),
              itemBuilder: (context, bible, _) =>
                  BibleDownloadCard(bible: bible, controller: controller),
            ),
          ],
        );
      },
    );
  }
}

class _StudyEngineStrip extends StatelessWidget {
  final DownloadsController controller;

  const _StudyEngineStrip({required this.controller});

  Widget _buildCard(
    BuildContext context, {
    required IconData icon,
    required Color iconColor,
    required String title,
    required String subtitle,
    required Widget trailing,
  }) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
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
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: iconColor.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                  border: Border.all(color: iconColor.withValues(alpha: 0.3)),
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleSmall?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppDimens.xs / 2),
                    Text(
                      subtitle,
                      maxLines: 2,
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
          Align(alignment: Alignment.centerRight, child: trailing),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.bibles, context);
    final state = controller.state;

    final cards = <Widget>[
      _buildCard(
        context,
        icon: Icons.auto_stories_outlined,
        iconColor: categoryColor,
        title: 'Verse Study Concepts DB',
        subtitle: 'Offline word & concept definitions per verse',
        trailing: DownloadActionPill(
          isInstalled: state.studyDbInstalled,
          isDownloading: state.isStudyDbDownloading,
          progress: state.studyDbProgress,
          onDownload: () => controller.downloadStudyDb(),
          onDelete: () async {
            final confirmed = await showDownloadConfirmDialog(
              context,
              title: 'Remove Study Database?',
              message:
                  'Verse study concepts will still stream online when '
                  'connected, but will not be available offline.',
            );
            if (confirmed) await controller.deleteStudyDb();
          },
        ),
      ),
      _buildCard(
        context,
        icon: Icons.hub_outlined,
        iconColor: categoryColor,
        title: 'Treasury of Scripture Knowledge',
        subtitle: 'Streamed per chapter • 0 MB',
        trailing: DecoratedBox(
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(AppDimens.radiusPill),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppDimens.md,
              vertical: AppDimens.xs + 2,
            ),
            child: Text(
              'Live',
              style: textTheme.labelLarge?.copyWith(
                color: tokens.onSurfaceMuted,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ),
      ),
    ];

    return ResponsiveDownloadGrid<Widget>(
      items: cards,
      itemBuilder: (_, widget, __) => widget,
    );
  }
}

/// Reusable Bible translation download card, shared with Global Search.
class BibleDownloadCard extends StatelessWidget {
  final BibleVersionMeta bible;
  final DownloadsController controller;

  const BibleDownloadCard({super.key, required this.bible, required this.controller});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.bibles, context);
    final shortCode = bible.id.length > 5
        ? bible.id.substring(0, 5).toUpperCase()
        : bible.id.toUpperCase();

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final isProtected = bible.id.toUpperCase() ==
            BibleDownloadManager.defaultVersionId.toUpperCase();
        final isInstalled = controller.isBibleInstalled(bible.id);
        final isDownloading = controller.isBibleDownloading(bible.id);
        final progress = controller.getBibleProgress(bible.id);
        final isIndeterminate = controller.isBibleIndeterminate(bible.id);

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
                    alignment: Alignment.center,
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    decoration: BoxDecoration(
                      color: categoryColor.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                      border: Border.all(color: categoryColor.withValues(alpha: 0.3)),
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        shortCode,
                        style: textTheme.labelMedium?.copyWith(
                          color: categoryColor,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          bible.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs / 2),
                        Text(
                          '${bible.language} • ${bible.sizeDisplay}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.info_outline, color: tokens.onSurfaceMuted),
                    tooltip: 'Details & License',
                    onPressed: () => BibleVersionInfoSheet.show(context, bible),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.sm),
              Align(
                alignment: Alignment.centerRight,
                child: DownloadActionPill(
                  isOnlineOnly: bible.isOnlineOnly,
                  isProtected: isProtected,
                  isInstalled: isInstalled,
                  isDownloading: isDownloading,
                  progress: progress,
                  isIndeterminate: isIndeterminate,
                  onDownload: () => controller.downloadBible(bible),
                  onDelete: () async {
                    final confirmed = await showDownloadConfirmDialog(
                      context,
                      title: 'Remove ${bible.name}?',
                      message: 'This deletes the offline copy of ${bible.name} '
                          '(${bible.sizeDisplay}) from your device.',
                    );
                    if (confirmed) await controller.deleteBible(bible.id);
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

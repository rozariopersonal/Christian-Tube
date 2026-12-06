import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../../models/downloads_state.dart';
import '../../services/download_filter_helper.dart';
import '../../services/download_language_resolver.dart';
import '../common/category_language_bar.dart';
import '../common/download_action_pill.dart';
import '../common/download_confirm_dialog.dart';
import '../common/download_empty_state.dart';
import '../common/responsive_download_grid.dart';
import '../common/storage_donut_card.dart';

/// Category view for browsing, previewing, and managing offline reader fonts.
class FontsCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const FontsCategoryView({
    super.key,
    required this.controller,
  });

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final allFonts = controller.allFonts;
        final languages = <String>[];
        for (final font in allFonts) {
          final label = DownloadLanguageResolver.displayName(font.canonicalLang);
          if (!languages.contains(label)) {
            languages.add(label);
          }
        }

        final selectedLang =
            controller.languageFilterFor(DownloadCategory.fonts);
        final scopedFonts = allFonts
            .where((f) => DownloadFilterHelper.matchesLanguageFilter(
                f.canonicalLang, selectedLang))
            .toList();
        final installedCount =
            scopedFonts.where(controller.isFontInstalled).length;
        final isBatchDownloading =
            scopedFonts.any(controller.isFontDownloading);

        final filtered = controller.filteredFonts;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            CategoryLanguageBar(
              categoryLabel: 'Fonts',
              languages: languages,
              selectedLanguage: selectedLang,
              onLanguageSelected: (lang) => controller
                  .setCategoryLanguageFilter(DownloadCategory.fonts, lang),
              showSavedOnly: controller.isSavedOnlyFor(DownloadCategory.fonts),
              onSavedToggleChanged: (saved) =>
                  controller.setCategorySavedOnly(DownloadCategory.fonts, saved),
              installedCount: installedCount,
              totalCount: scopedFonts.length,
              isBatchDownloading: isBatchDownloading,
              canRemove: installedCount > 0,
              onDownloadBatch: () =>
                  controller.downloadFontsForLanguage(selectedLang),
              onRemoveLanguage: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove $selectedLang Fonts?',
                  message:
                      'This will delete all downloaded $selectedLang reader fonts from your device.',
                );
                if (confirmed) {
                  await controller.removeFontsForLanguage(selectedLang);
                }
              },
            ),
            const SizedBox(height: AppDimens.lg),
            ResponsiveDownloadGrid<DownloadFontItem>(
              items: filtered,
              emptyWidget: DownloadEmptyState(
                icon: Icons.font_download_off_rounded,
                title: 'No fonts found',
                subtitle: 'Try adjusting your search query or language filter.',
                onResetFilters: () =>
                    controller.resetCategoryFilters(DownloadCategory.fonts),
              ),
              itemBuilder: (context, item, _) => FontSpecimenDownloadCard(
                item: item,
                controller: controller,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Specimen card for an offline reader font with a live typography preview.
///
/// Exported publicly so Global Search can reuse the exact same card.
class FontSpecimenDownloadCard extends StatelessWidget {
  final DownloadFontItem item;
  final DownloadsController controller;

  const FontSpecimenDownloadCard({
    super.key,
    required this.item,
    required this.controller,
  });

  static const Map<String, String> _verseSnippets = {
    'en': 'In the beginning was the Word, and the Word was with God.',
    'ta': 'ஆதியிலே வார்த்தை இருந்தது, அந்த வார்த்தை தேவனிடத்திலிருந்தது.',
    'ml': 'ആദിയിൽ വചനം ഉണ്ടായിരുന്നു; വചനം ദൈവത്തോടുകൂടെ ആയിരുന്നു.',
    'te': 'ఆదియందు వాక్యముండెను, వాక్యము దేవునియొద్ద ఉండెను.',
    'hi': 'आदि में वचन था, और वचन परमेश्वर के साथ था।',
    'kn': 'ಆದಿಯಲ್ಲಿ ವಾಕ್ಯವಿತ್ತು, ಆ ವಾಕ್ಯವು ದೇವರ ಬಳಿಯಲ್ಲಿತ್ತು.',
  };

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor =
        downloadCategoryColor(DownloadCategory.fonts, context);

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final isInstalled = controller.isFontInstalled(item);
        final isDownloading = controller.isFontDownloading(item);
        final langLabel =
            DownloadLanguageResolver.displayName(item.canonicalLang);
        final styleLabel = item.isReadingStyle ? 'Reading' : 'Display';
        final snippet = item.option.sampleText ??
            _verseSnippets[item.canonicalLang] ??
            _verseSnippets['en']!;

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
                    child: Text(
                      item.option.sampleGlyph,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleMedium?.copyWith(
                        fontFamily: isInstalled ? item.fontFamily : null,
                        color: categoryColor,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppDimens.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          item.option.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs),
                        Wrap(
                          spacing: AppDimens.xs,
                          runSpacing: AppDimens.xs,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            DecoratedBox(
                              decoration: BoxDecoration(
                                color: tokens.surfaceVariant,
                                borderRadius:
                                    BorderRadius.circular(AppDimens.radiusPill),
                                border: Border.all(color: tokens.surfaceBorder),
                              ),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppDimens.sm,
                                  vertical: 2,
                                ),
                                child: Text(
                                  styleLabel,
                                  style: textTheme.labelMedium?.copyWith(
                                    color: tokens.onSurfaceMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            Text(
                              langLabel,
                              style: textTheme.bodyMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.md),
              Container(
                padding: const EdgeInsets.all(AppDimens.md),
                decoration: BoxDecoration(
                  color: tokens.background,
                  borderRadius: BorderRadius.circular(AppDimens.radiusSm),
                  border: Border.all(color: tokens.surfaceBorder),
                ),
                child: Text(
                  snippet,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.bodyMedium?.copyWith(
                    fontFamily: isInstalled ? item.fontFamily : null,
                    color: tokens.onSurface,
                    height: 1.45,
                  ),
                ),
              ),
              const SizedBox(height: AppDimens.md),
              Align(
                alignment: Alignment.centerRight,
                child: DownloadActionPill(
                  isInstalled: isInstalled,
                  isDownloading: isDownloading,
                  isIndeterminate: true,
                  onDownload: () => controller.downloadFont(item),
                  onDelete: () async {
                    final confirmed = await showDownloadConfirmDialog(
                      context,
                      title: 'Remove ${item.option.name}?',
                      message:
                          'This font will be removed from offline reader storage.',
                    );
                    if (confirmed) {
                      await controller.deleteFont(item);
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

import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../../books/models/book.dart';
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

/// Books category view with the Complete Books & Commentaries bundle hero card,
/// language filter & batch bar, and responsive grid of individual books.
class BooksCategoryView extends StatelessWidget {
  final DownloadsController controller;

  const BooksCategoryView({
    super.key,
    required this.controller,
  });

  List<String> _availableLanguages(List<Book> books) {
    final found = <String>{};
    for (final b in books) {
      if (b.language.trim().isEmpty) continue;
      final display = DownloadLanguageResolver.displayName(b.language);
      if (display.isNotEmpty && display != 'All') {
        found.add(display);
      }
    }
    return found.toList()..sort();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final state = controller.state;
        final selectedLang =
            controller.languageFilterFor(DownloadCategory.books);
        final savedOnly = controller.isSavedOnlyFor(DownloadCategory.books);
        final languages = _availableLanguages(state.books);

        final matchingBooks = state.books
            .where((b) => DownloadFilterHelper.matchesLanguageFilter(
                b.language, selectedLang))
            .toList();
        final installedCount = matchingBooks
            .where((b) => controller.isBookInstalled(b.id))
            .length;
        final isBatchDownloading = state.isBooksBundleDownloading ||
            matchingBooks.any((b) => controller.isBookDownloading(b.id));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _BooksBundleHeroCard(controller: controller),
            const SizedBox(height: AppDimens.lg),
            CategoryLanguageBar(
              categoryLabel: 'Books',
              languages: languages,
              selectedLanguage: selectedLang,
              onLanguageSelected: (lang) => controller
                  .setCategoryLanguageFilter(DownloadCategory.books, lang),
              showSavedOnly: savedOnly,
              onSavedToggleChanged: (saved) =>
                  controller.setCategorySavedOnly(DownloadCategory.books, saved),
              installedCount: installedCount,
              totalCount: matchingBooks.length,
              isBatchDownloading: isBatchDownloading,
              canRemove: installedCount > 0,
              onDownloadBatch: () =>
                  controller.downloadBooksForLanguage(selectedLang),
              onRemoveLanguage: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove $selectedLang Books?',
                  message:
                      'This removes $installedCount downloaded $selectedLang '
                      'book(s) from this device.',
                );
                if (confirmed) {
                  await controller.removeBooksForLanguage(selectedLang);
                }
              },
            ),
            const SizedBox(height: AppDimens.lg),
            ResponsiveDownloadGrid<Book>(
              items: controller.filteredBooks,
              emptyWidget: DownloadEmptyState(
                title: 'No Books Found',
                subtitle: 'Try adjusting your language filter or search query.',
                onResetFilters: () =>
                    controller.resetCategoryFilters(DownloadCategory.books),
              ),
              itemBuilder: (context, book, _) => BookDownloadCard(
                book: book,
                controller: controller,
              ),
            ),
          ],
        );
      },
    );
  }
}

class _BooksBundleHeroCard extends StatelessWidget {
  final DownloadsController controller;

  const _BooksBundleHeroCard({required this.controller});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor = downloadCategoryColor(DownloadCategory.books, context);
    final state = controller.state;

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
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: categoryColor.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                  border:
                      Border.all(color: categoryColor.withValues(alpha: 0.3)),
                ),
                child: Icon(
                  Icons.library_books_outlined,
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
                      'Complete Books & Commentaries',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppDimens.xs),
                    Text(
                      state.books.isEmpty
                          ? 'Save the entire book library for offline reading '
                              'and instant search.'
                          : 'Save the entire ${state.books.length}-book library '
                              'for offline reading and instant search.',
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
          const SizedBox(height: AppDimens.md),
          Align(
            alignment: Alignment.centerRight,
            child: DownloadActionPill(
              isInstalled: state.booksBundleInstalled,
              isDownloading: state.isBooksBundleDownloading,
              progress: state.booksBundleProgress,
              downloadLabel: 'Get All',
              onResync: controller.downloadBooksBundle,
              onDownload: controller.downloadBooksBundle,
              onDelete: () async {
                final confirmed = await showDownloadConfirmDialog(
                  context,
                  title: 'Remove All Books?',
                  message:
                      'This deletes the offline books bundle from your '
                      'device. You can still read books online.',
                );
                if (confirmed) {
                  await controller.deleteBooksBundle();
                }
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Reusable book download card, shared with Global Search.
class BookDownloadCard extends StatelessWidget {
  final Book book;
  final DownloadsController controller;

  const BookDownloadCard({
    super.key,
    required this.book,
    required this.controller,
  });

  String _subtitleText() {
    final parts = <String>[
      book.author,
      '${book.totalPages} pages',
    ];
    if (book.language.trim().isNotEmpty) {
      parts.add(DownloadLanguageResolver.displayName(book.language));
    }
    if (book.downloadSizeFormatted.trim().isNotEmpty) {
      parts.add(book.downloadSizeFormatted.trim());
    }
    return parts.join(' • ');
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final categoryColor = downloadCategoryColor(DownloadCategory.books, context);

    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final isInstalled = controller.isBookInstalled(book.id);
        final isCoveredByBundle =
            controller.state.booksBundleInstalled && isInstalled;
        final isDownloading = controller.isBookDownloading(book.id);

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
                      Icons.menu_book_rounded,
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
                          book.title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppDimens.xs / 2),
                        Text(
                          _subtitleText(),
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
              Align(
                alignment: Alignment.centerRight,
                child: DownloadActionPill(
                  isCoveredByBundle: isCoveredByBundle,
                  isInstalled: isInstalled,
                  isDownloading: isDownloading,
                  isIndeterminate: true,
                  onDownload: () => controller.downloadSingleBook(
                    book.id,
                    language: book.language,
                  ),
                  onDelete: () async {
                    final confirmed = await showDownloadConfirmDialog(
                      context,
                      title: 'Remove ${book.title}?',
                      message:
                          'This deletes the offline copy of "${book.title}" '
                          'from your device.',
                    );
                    if (confirmed) {
                      await controller.deleteBook(book.id);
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

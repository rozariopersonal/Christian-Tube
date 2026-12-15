import 'package:flutter/material.dart';

import '../../../../core/dimens.dart';
import '../../../../core/theme/app_tokens.dart';
import '../../controllers/downloads_controller.dart';
import '../../models/download_category.dart';
import '../categories/articles_category_view.dart';
import '../categories/audio_category_view.dart';
import '../categories/bibles_category_view.dart';
import '../categories/books_category_view.dart';
import '../categories/dictionaries_category_view.dart';
import '../categories/fonts_category_view.dart';
import '../categories/songs_category_view.dart';
import 'download_empty_state.dart';
import 'downloads_bento_overview.dart';
import 'responsive_download_grid.dart';
import 'storage_donut_card.dart';

/// Unified Global Search results view rendering matching items across all 7
/// download categories using each category's tailored card widget.
class DownloadsSearchResults extends StatelessWidget {
  final DownloadsController controller;
  final VoidCallback onResetSearch;

  const DownloadsSearchResults({
    super.key,
    required this.controller,
    required this.onResetSearch,
  });

  bool _matchesSongs(String query) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return false;
    const keywords = [
      'songs',
      'hymns',
      'songbook',
      'christian',
      'praise',
      'worship',
      'lyrics',
      'english',
      'tamil',
      'malayalam',
    ];
    return keywords.any((k) => k.contains(q) || q.contains(k));
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final bibles = controller.globalSearchBibles;
        final books = controller.globalSearchBooks;
        final articles = controller.globalSearchArticles;
        final dicts = controller.globalSearchDictionaries;
        final fonts = controller.globalSearchFonts;
        final audio = controller.filteredAudio;
        final showSongs = _matchesSongs(controller.state.globalSearch);

        final hasAny = bibles.isNotEmpty ||
            books.isNotEmpty ||
            articles.isNotEmpty ||
            dicts.isNotEmpty ||
            fonts.isNotEmpty ||
            audio.isNotEmpty ||
            showSongs;

        if (!hasAny) {
          return DownloadEmptyState(
            title: 'No matching downloads',
            subtitle: 'Try another keyword or clear your search.',
            resetLabel: 'Clear Search',
            onResetFilters: onResetSearch,
          );
        }

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (bibles.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.bibles,
                count: bibles.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: bibles,
                itemBuilder: (ctx, item, _) =>
                    BibleDownloadCard(bible: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (books.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.books,
                count: books.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: books,
                itemBuilder: (ctx, item, _) =>
                    BookDownloadCard(book: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (articles.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.articles,
                count: articles.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: articles,
                itemBuilder: (ctx, item, _) =>
                    ArticlePackCard(pack: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (dicts.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.dictionaries,
                count: dicts.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: dicts,
                itemBuilder: (ctx, item, _) =>
                    DictionaryDownloadCard(dict: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (fonts.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.fonts,
                count: fonts.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: fonts,
                itemBuilder: (ctx, item, _) =>
                    FontSpecimenDownloadCard(item: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (audio.isNotEmpty) ...[
              _SearchSectionHeader(
                category: DownloadCategory.audio,
                count: audio.length,
              ),
              const SizedBox(height: AppDimens.sm),
              ResponsiveDownloadGrid(
                items: audio,
                itemBuilder: (ctx, item, _) =>
                    AudioSeriesDownloadCard(series: item, controller: controller),
              ),
              const SizedBox(height: AppDimens.lg),
            ],
            if (showSongs) ...[
              const _SearchSectionHeader(
                category: DownloadCategory.songs,
                count: 1,
              ),
              const SizedBox(height: AppDimens.sm),
              SongbookDownloadCard(controller: controller),
            ],
          ],
        );
      },
    );
  }
}

class _SearchSectionHeader extends StatelessWidget {
  final DownloadCategory category;
  final int count;

  const _SearchSectionHeader({
    required this.category,
    required this.count,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final color = downloadCategoryColor(category, context);

    return Row(
      children: [
        Icon(downloadCategoryIcon(category), size: 18, color: color),
        const SizedBox(width: AppDimens.sm),
        Expanded(
          child: Text(
            '${category.label} ($count)',
            style: textTheme.titleMedium?.copyWith(
              color: tokens.onSurface,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    );
  }
}

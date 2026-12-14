import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/app_staggered_entrance.dart';
import '../../../shared/ui/language_dropdown.dart';
import '../controllers/article_browser_controller.dart';
import '../models/wftw_index_entry.dart';
import '../services/wftw_index_service.dart';
import '../widgets/article_row.dart';

/// Multi-language articles browser: thin assembler over
/// [ArticleBrowserController], supporting adaptive list/grid layout,
/// instant + offline FTS5 content search, and smooth state transitions.
class ArticleBrowserScreen extends StatefulWidget {
  final WftwIndexLoader? loader;
  final LibraryLanguagesController? langController;
  final OfflineArticleSearchFn? offlineSearch;

  const ArticleBrowserScreen({
    super.key,
    this.loader,
    this.langController,
    this.offlineSearch,
  });

  @override
  State<ArticleBrowserScreen> createState() => _ArticleBrowserScreenState();
}

class _ArticleBrowserScreenState extends State<ArticleBrowserScreen> {
  final TextEditingController _searchController = TextEditingController();
  late final ArticleBrowserController _controller;

  @override
  void initState() {
    super.initState();
    _controller = ArticleBrowserController(
      loader: widget.loader,
      langController: widget.langController,
      offlineSearch: widget.offlineSearch,
    )..loadEntries();
  }

  @override
  void dispose() {
    _searchController.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _openArticle(WftwIndexEntry entry) {
    final lang = entry.lang == 'en' ? null : entry.lang;
    final uri = lang != null
        ? Uri(path: '/article/${entry.id}', queryParameters: {'lang': lang})
            .toString()
        : '/article/${entry.id}';
    context.push(
      uri,
      extra: {'title': entry.title, if (lang != null) 'lang': lang},
    );
  }

  void _clearSearch() {
    _searchController.clear();
    _controller.setSearchQuery('', immediate: true);
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return ListenableBuilder(
      listenable: Listenable.merge([_controller, _controller.langController]),
      builder: (context, _) {
        final state = _controller.state;
        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            backgroundColor: tokens.background,
            foregroundColor: tokens.onSurface,
            title: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Articles',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                if (state.entries.isNotEmpty)
                  Text(
                    _controller.countLabel,
                    style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 12),
                  ),
              ],
            ),
            actions: [
              IconButton(
                icon: Icon(Icons.refresh, color: tokens.onSurfaceMuted, size: 21),
                tooltip: 'Refresh articles',
                onPressed: () => _controller.loadEntries(forceRefresh: true),
              ),
            ],
          ),
          body: AppContentSwitcher(
            child: _buildTopLevelBody(context, state, tokens),
          ),
        );
      },
    );
  }

  Widget _buildTopLevelBody(
    BuildContext context,
    ArticleBrowserState state,
    AppTokens tokens,
  ) {
    if (state.isLoading && state.entries.isEmpty) {
      return _buildSkeletonBody(context, tokens);
    }

    if (state.error != null && state.entries.isEmpty) {
      return Center(
        key: const ValueKey('articles_error'),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.cloud_off_rounded,
                color: tokens.onSurfaceMuted,
                size: 40,
              ),
              const SizedBox(height: 12),
              Text(
                'Could not load articles.',
                textAlign: TextAlign.center,
                style: TextStyle(color: tokens.onSurfaceMuted),
              ),
              const SizedBox(height: 16),
              FilledButton.tonal(
                onPressed: () => _controller.loadEntries(forceRefresh: true),
                style: FilledButton.styleFrom(
                  backgroundColor: tokens.surfaceVariant,
                  foregroundColor: tokens.onSurface,
                ),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }

    final byYear = _controller.byYear;

    return MaxWidthBox(
      key: const ValueKey('articles_shell'),
      maxWidth: 1080,
      child: Column(
        children: [
          _buildLanguageFilter(tokens),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _searchController,
              onChanged: _controller.setSearchQuery,
              decoration: InputDecoration(
                hintText: 'Search articles & offline content...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _searchController.text.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.clear_rounded),
                        onPressed: _clearSearch,
                      ),
                filled: true,
                fillColor: tokens.surfaceVariant,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: BorderSide(color: tokens.surfaceBorder),
                ),
                contentPadding: const EdgeInsets.symmetric(vertical: 12),
              ),
            ),
          ),
          if (state.isSearching)
            LinearProgressIndicator(
              minHeight: 2,
              color: tokens.accent,
              backgroundColor: tokens.surfaceVariant,
            ),
          Expanded(
            child: AppContentSwitcher(
              child: byYear.isEmpty
                  ? _buildEmptyState(state, tokens)
                  : _buildResultsScrollView(context, byYear, tokens),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(ArticleBrowserState state, AppTokens tokens) {
    final hasQuery = state.query.trim().isNotEmpty;
    return Center(
      key: const ValueKey('articles_empty'),
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.article_outlined,
              color: tokens.onSurfaceMuted,
              size: 40,
            ),
            const SizedBox(height: 12),
            Text(
              hasQuery
                  ? 'No articles match "${state.query.trim()}".'
                  : 'No articles available.',
              textAlign: TextAlign.center,
              style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 14),
            ),
            if (hasQuery) ...[
              const SizedBox(height: 14),
              FilledButton.tonal(
                onPressed: _clearSearch,
                style: FilledButton.styleFrom(
                  backgroundColor: tokens.surfaceVariant,
                  foregroundColor: tokens.onSurface,
                ),
                child: const Text('Clear search'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildResultsScrollView(
    BuildContext context,
    Map<int, List<WftwIndexEntry>> byYear,
    AppTokens tokens,
  ) {
    final screenClass = ScreenClass.of(context);
    final useGrid = screenClass != ScreenClass.compact;
    final textScale =
        MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.5);
    final gridExtent = 92.0 + (textScale - 1.0).clamp(0.0, 1.5) * 64.0;

    return RefreshIndicator(
      key: const ValueKey('articles_loaded'),
      onRefresh: () => _controller.loadEntries(forceRefresh: true),
      color: tokens.accent,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          for (final yearGroup in byYear.entries) ...[
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                child: Row(
                  children: [
                    Text(
                      '${yearGroup.key}',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 17,
                        color: tokens.onSurface,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: tokens.accent.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        '${yearGroup.value.length}',
                        style: TextStyle(
                          color: tokens.accent,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (useGrid)
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                sliver: SliverGrid(
                  gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 460,
                    mainAxisExtent: gridExtent,
                    mainAxisSpacing: 10,
                    crossAxisSpacing: 12,
                  ),
                  delegate: SliverChildBuilderDelegate(
                    (context, index) {
                      final entry = yearGroup.value[index];
                      final card = ArticleRow(
                        entry: entry,
                        compactGridPadding: true,
                        isBodyMatch: _controller.isOfflineBodyMatch(entry),
                        onTap: () => _openArticle(entry),
                      );
                      return index < 8
                          ? AppStaggeredEntrance(index: index, child: card)
                          : card;
                    },
                    childCount: yearGroup.value.length,
                  ),
                ),
              )
            else
              SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, index) {
                    final entry = yearGroup.value[index];
                    final row = ArticleRow(
                      entry: entry,
                      isBodyMatch: _controller.isOfflineBodyMatch(entry),
                      onTap: () => _openArticle(entry),
                    );
                    return index < 8
                        ? AppStaggeredEntrance(index: index, child: row)
                        : row;
                  },
                  childCount: yearGroup.value.length,
                ),
              ),
          ],
          SliverToBoxAdapter(
            child: SizedBox(height: MediaQuery.paddingOf(context).bottom + 24),
          ),
        ],
      ),
    );
  }

  Widget _buildSkeletonBody(BuildContext context, AppTokens tokens) {
    final screenClass = ScreenClass.of(context);
    final useGrid = screenClass != ScreenClass.compact;
    return MaxWidthBox(
      key: const ValueKey('articles_skeleton'),
      maxWidth: 1080,
      child: useGrid
          ? GridView.builder(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 460,
                mainAxisExtent: 86,
                mainAxisSpacing: 10,
                crossAxisSpacing: 12,
              ),
              itemCount: 8,
              itemBuilder: (_, __) => _SkeletonArticleCard(tokens: tokens),
            )
          : ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              itemCount: 8,
              itemBuilder: (_, __) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _SkeletonArticleCard(tokens: tokens),
              ),
            ),
    );
  }

  Widget _buildLanguageFilter(AppTokens tokens) {
    final langState = _controller.langController.state;
    if (langState.availableLanguages.length <= 1) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: LanguageDropdown(
        selectedLanguages: langState.selectedLanguages,
        availableLanguages: langState.availableLanguages,
        itemCounts: _controller.languageCounts,
        onLanguagesSelected: _controller.langController.selectLanguages,
        itemNoun: 'articles',
        headerTitle: 'Articles by Language',
      ),
    );
  }
}

class _SkeletonArticleCard extends StatelessWidget {
  final AppTokens tokens;
  const _SkeletonArticleCard({required this.tokens});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(12),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  height: 14,
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
                const SizedBox(height: 8),
                Container(
                  height: 11,
                  width: 120,
                  decoration: BoxDecoration(
                    color: tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

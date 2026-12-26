import 'package:flutter/material.dart';

import '../../../shared/ui/app_feedback_state.dart';

import 'package:go_router/go_router.dart';

import '../../../shared/ui/pill_search_field.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../core/services/ai_search_launcher.dart';
import '../../../core/api/github_data_service.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/app_staggered_entrance.dart';
import '../../../shared/ui/library_language_chips.dart';
import '../controllers/article_browser_controller.dart';
import '../models/wftw_index_entry.dart';
import '../services/wftw_index_service.dart';
import '../widgets/article_row.dart';
import '../widgets/article_filter_strip.dart';
import '../services/article_collections.dart';
import '../../../shared/tutorials/pop_up_help_fab.dart';
import '../../../shared/tutorials/tutorial_clip.dart';
import '../../../shared/tutorials/tutorial_prompt_controller.dart';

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
  late final TutorialPromptController _tutorialController =
      TutorialPromptController(clip: TutorialClip.articles);

  @override
  void initState() {
    super.initState();
    _controller = ArticleBrowserController(
      loader: widget.loader,
      langController: widget.langController,
      offlineSearch: widget.offlineSearch,
    )..loadEntries();
    _tutorialController.initialize();
  }

  @override
  void dispose() {
    _searchController.dispose();
    _controller.dispose();
    _tutorialController.dispose();
    super.dispose();
  }

  void _openArticle(WftwIndexEntry entry) {
    final lang = entry.lang == 'en' ? null : entry.lang;
    final uri = lang != null
        ? Uri(
            path: '/article/${entry.id}',
            queryParameters: {'lang': lang},
          ).toString()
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
      listenable: _controller,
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
                    style: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 12,
                    ),
                  ),
              ],
            ),
            actions: [
              IconButton(
                icon: Icon(
                  Icons.refresh,
                  color: tokens.onSurfaceMuted,
                  size: 21,
                ),
                tooltip: 'Refresh articles',
                onPressed: () => _controller.loadEntries(forceRefresh: true),
              ),
            ],
          ),
          body: AppContentSwitcher(
            child: _buildTopLevelBody(context, state, tokens),
          ),
          floatingActionButton: PopUpHelpFab(controller: _tutorialController),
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
      return Semantics(
        liveRegion: true,
        excludeSemantics: true,
        label: 'Loading articles',
        child: _buildSkeletonBody(context, tokens),
      );
    }

    if (state.error != null && state.entries.isEmpty) {
      return AppFeedbackState(
        key: const ValueKey('articles_error'),
        kind: AppFeedbackKind.error,
        title: 'Could not load articles.',
        action: AppFeedbackRetry(
          onPressed: () => _controller.loadEntries(forceRefresh: true),
        ),
      );
    }

    final byYear = _controller.byYear;

    return MaxWidthBox(
      key: const ValueKey('articles_shell'),
      maxWidth: 1080,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: PillSearchField(
              controller: _searchController,
              label: 'Search articles',
              hintText: 'Search articles & offline content...',
              onChanged: _controller.setSearchQuery,
              onClear: _clearSearch,
            ),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: LibraryLanguageChips(
              languages: _controller.pageLanguages,
              leading: AppChoiceChip(
                key: const ValueKey('article-favourites-filter'),
                label: 'Favourites',
                selected: _controller.favouritesOnly,
                selectionColor: tokens.favourite,
                showCheckmark: false,
                avatar: Icon(
                    _controller.favouritesOnly
                        ? Icons.favorite
                        : Icons.favorite_border,
                    size: 16,
                    color: _controller.favouritesOnly
                        ? tokens.favourite
                        : tokens.onSurfaceMuted),
                onSelected: (_) => _controller.toggleFavourites(),
              ),
            ),
          ),
          if (ArticleCollections.instance.hasGuestCollections)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('Merge guest article collections?',
                      style: Theme.of(context).textTheme.bodyMedium),
                  AppChoiceChip(
                      label: 'Merge',
                      selected: false,
                      showCheckmark: false,
                      onSelected: (_) =>
                          ArticleCollections.instance.mergeGuestCollections()),
                  AppChoiceChip(
                      label: 'Dismiss',
                      selected: false,
                      showCheckmark: false,
                      onSelected: (_) =>
                          ArticleCollections.instance.dismissGuestMerge()),
                ],
              ),
            ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: ArticleFilterStrip(controller: _controller),
          ),
          if (state.isSearching)
            LinearProgressIndicator(
              minHeight: 2,
              semanticsLabel: 'Searching articles',
              color: tokens.accent,
              backgroundColor: tokens.surfaceVariant,
            ),
          Expanded(
            child: AppContentSwitcher(
              child: byYear.isEmpty
                  ? _buildEmptyState(state)
                  : _buildResultsScrollView(context, byYear, tokens),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(ArticleBrowserState state) {
    final query = state.query.trim();
    return AppFeedbackState(
      key: const ValueKey('articles_empty'),
      icon: query.isEmpty ? Icons.article_outlined : Icons.search_off_rounded,
      title: query.isEmpty
          ? 'No articles available.'
          : 'No articles match "$query".',
      action: query.isEmpty
          ? null
          : FilledButton.tonal(
              onPressed: _clearSearch,
              child: const Text('Clear search'),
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
    final gridExtent = 220.0 + (textScale - 1.0).clamp(0.0, 2.0) * 180.0;

    return RefreshIndicator(
      key: const ValueKey('articles_loaded'),
      onRefresh: () => _controller.loadEntries(forceRefresh: true),
      color: tokens.accent,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          if (_controller.state.query.trim().isNotEmpty)
            SliverToBoxAdapter(
                child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: AppChoiceChip(
                  label: 'Ask AI about these articles',
                  icon: Icons.auto_awesome,
                  showCheckmark: false,
                  selected: false,
                  onSelected: (_) => AiSearchLauncher.launchArticles(context,
                      query: _controller.state.query,
                      articleUrls: byYear.values
                          .expand((e) => e)
                          .take(8)
                          .map((e) =>
                              GitHubDataService.languageArticlePublicUrl(
                                  e.lang, e.id))
                          .toList())),
            )),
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
                          color: tokens.accentText,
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
                  delegate: SliverChildBuilderDelegate((context, index) {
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
                  }, childCount: yearGroup.value.length),
                ),
              )
            else
              SliverList(
                delegate: SliverChildBuilderDelegate((context, index) {
                  final entry = yearGroup.value[index];
                  final row = ArticleRow(
                    entry: entry,
                    isBodyMatch: _controller.isOfflineBodyMatch(entry),
                    onTap: () => _openArticle(entry),
                  );
                  return index < 8
                      ? AppStaggeredEntrance(index: index, child: row)
                      : row;
                }, childCount: yearGroup.value.length),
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

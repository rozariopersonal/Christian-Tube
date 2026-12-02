import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/language_meta.dart';
import '../controllers/audio_library_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_filter_sheet.dart';
import '../widgets/audio_home_shelves.dart';
import '../widgets/audio_library_view.dart';

/// YouTube Music–inspired Audio Home & Unified Shared Library (`/audio`).
///
/// Thin assembler: all behavioral state lives in [AudioLibraryController].
class AudioLibraryScreen extends StatefulWidget {
  final LibraryLanguagesController? langController;
  final String? initialView;
  final String? initialScope;
  final AudioLibraryController? controller;

  const AudioLibraryScreen({
    super.key,
    this.langController,
    this.initialView,
    this.initialScope,
    this.controller,
  });

  @override
  State<AudioLibraryScreen> createState() => _AudioLibraryScreenState();
}

class _AudioLibraryScreenState extends State<AudioLibraryScreen> {
  late final AudioLibraryController _controller;
  late final bool _ownsController;

  @override
  void initState() {
    super.initState();
    if (widget.controller != null) {
      _controller = widget.controller!;
      _ownsController = false;
    } else {
      _controller = AudioLibraryController(
        langController: widget.langController,
        initialView: AudioHomeView.fromQuery(widget.initialView),
        initialScope: AudioHomeScope.fromQuery(widget.initialScope),
      );
      _ownsController = true;
    }
  }

  @override
  void didUpdateWidget(covariant AudioLibraryScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialView != widget.initialView ||
        oldWidget.initialScope != widget.initialScope) {
      _controller.syncRouteParams(
        viewParam: widget.initialView,
        scopeParam: widget.initialScope,
      );
    }
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  void _replaceAudioRoute({
    required AudioHomeView view,
    required AudioHomeScope scope,
  }) {
    final router = GoRouter.maybeOf(context);
    if (router == null) return;
    final query = view == AudioHomeView.library
        ? 'view=library'
        : 'view=home&scope=${scope.queryValue}';
    router.replace('/audio?$query');
  }

  void _selectScope(AudioHomeScope scope) {
    _controller.selectScope(scope);
    _replaceAudioRoute(view: AudioHomeView.home, scope: scope);
  }

  void _selectLibrary() {
    _controller.selectLibraryView();
    _replaceAudioRoute(view: AudioHomeView.library, scope: _controller.state.scope);
  }

  Future<void> _openFilterSheet() async {
    final state = _controller.state;
    final applied = await showAudioFilterSheet(
      context,
      initialDraft: state.filter,
      availableLanguages: state.availableLanguages,
      availableTopics: state.availableTopics,
      countBuilder: state.countMatchingSeries,
    );
    if (applied != null) {
      _controller.applyFilter(applied);
    }
  }

  void _pushRoute(String location, {Object? extra}) {
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      router.push(location, extra: extra);
    }
  }

  void _openSeries(AudioSeries series) {
    _pushRoute('/audio/series/${series.id}', extra: series);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        final state = _controller.state;

        return Scaffold(
          backgroundColor: tokens.background,
          body: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                stops: const [0.0, 0.28],
                colors: [
                  context.accent.withValues(alpha: 0.12),
                  tokens.background,
                ],
              ),
            ),
            child: SafeArea(
              bottom: false,
              child: MaxWidthBox(
                child: RefreshIndicator(
                  onRefresh: () => _controller.loadData(forceRefresh: true),
                  child: CustomScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    slivers: [
                      // Minimal YT Music top bar (zero manual back arrow)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Audio',
                                  style: theme.textTheme.headlineSmall?.copyWith(
                                    fontWeight: FontWeight.w800,
                                    color: tokens.onSurface,
                                  ),
                                ),
                              ),
                              _FilterIconButton(
                                activeCount: state.activeFilterCount,
                                onPressed: _openFilterSheet,
                              ),
                              IconButton(
                                icon: Icon(
                                  Icons.search_rounded,
                                  color: tokens.onSurface,
                                ),
                                tooltip: 'Search Audio',
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                onPressed: () => _pushRoute('/audio/search'),
                              ),
                            ],
                          ),
                        ),
                      ),

                      // Single horizontal pill row
                      SliverToBoxAdapter(
                        child: AudioScopePillRow(
                          view: state.view,
                          scope: state.scope,
                          onSelectScope: _selectScope,
                          onSelectLibrary: _selectLibrary,
                        ),
                      ),

                      // Active filter chips directly beneath pill row
                      if (state.view == AudioHomeView.home &&
                          state.hasActiveFilters)
                        SliverToBoxAdapter(
                          child: _ActiveFilterStrip(
                            state: state,
                            onRemoveLang: _controller.removeLanguageFilter,
                            onRemoveTopic: _controller.removeTopicFilter,
                            onRemoveBook: _controller.clearBookFilter,
                            onClearAll: _controller.clearFilter,
                          ),
                        ),

                      // Graceful Offline-First banner (Mobile only)
                      if (!kIsWeb && state.isOffline)
                        SliverToBoxAdapter(
                          child: AudioOfflineBanner(
                            downloadCount: state.downloadedEntries.length,
                            onOpenDownloads: () =>
                                _pushRoute('/audio/downloads'),
                          ),
                        ),

                      if (state.isLoading && state.allSeries.isEmpty && !state.isOffline)
                        const SliverFillRemaining(
                          hasScrollBody: false,
                          child: Center(child: CircularProgressIndicator()),
                        )
                      else if (state.view == AudioHomeView.library)
                        SliverToBoxAdapter(
                          child: AudioLibraryView(
                            state: state,
                            onOpenLiked: () => _pushRoute('/audio/liked'),
                            onOpenWatchLater: () =>
                                _pushRoute('/audio/watch-later'),
                            onOpenDownloads: () =>
                                _pushRoute('/audio/downloads'),
                            onOpenHistory: () => _pushRoute('/audio/history'),
                            onClearHistory: _controller.clearHistory,
                            onOpenPlaylist: (p) => _pushRoute(
                              '/audio/playlists/${p.id}',
                              extra: p,
                            ),
                            onCreatePlaylist: (title, desc) =>
                                _controller.createPlaylist(
                              title: title,
                              description: desc,
                            ),
                            onRenamePlaylist: _controller.renamePlaylist,
                            onDeletePlaylist: _controller.deletePlaylist,
                            onOpenChannel: (ch) =>
                                _pushRoute('/audio/channel/${ch.id}'),
                            onOpenAllFollowed: () =>
                                _pushRoute('/audio/followed'),
                          ),
                        )
                      else
                        ..._buildHomeSlivers(context, state),

                      const SliverToBoxAdapter(child: SizedBox(height: 112)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  List<Widget> _buildHomeSlivers(
    BuildContext context,
    AudioLibraryViewState state,
  ) {
    final quickPicks = state.quickPickTracks;
    final followed = state.followedChannelSeries;
    final featured = state.filteredFeaturedSeries;
    final recent = state.recentlyAddedSeries;
    final listenAgain = state.listenAgainItems;

    final isEmptyAll = quickPicks.isEmpty &&
        followed.isEmpty &&
        featured.isEmpty &&
        recent.isEmpty &&
        listenAgain.isEmpty;

    if (isEmptyAll) {
      return [
        SliverFillRemaining(
          hasScrollBody: false,
          child: _EmptyAudioState(
            hasFilters: state.hasActiveFilters,
            isFollowingScope: state.scope == AudioHomeScope.following,
            onClearFilters: _controller.clearFilter,
            onBrowseChannels: () => _pushRoute('/channels'),
          ),
        ),
      ];
    }

    return [
      if (listenAgain.isNotEmpty)
        SliverToBoxAdapter(
          child: AudioListenAgainShelf(entries: listenAgain),
        ),
      if (quickPicks.isNotEmpty)
        SliverToBoxAdapter(
          child: AudioQuickPicksSection(
            title: state.isOffline ? 'Downloaded for offline' : 'Quick picks',
            tracks: quickPicks,
            isLiked: state.isTrackLiked,
            isWatchLater: state.isTrackWatchLater,
            onToggleLike: _controller.toggleLikeTrack,
            onToggleWatchLater: _controller.toggleWatchLaterTrack,
          ),
        ),
      if (followed.isNotEmpty)
        SliverToBoxAdapter(
          child: AudioSeriesShelf(
            title: 'From followed channels',
            seriesList: followed,
            onOpenSeries: _openSeries,
            onSeeAll: () => _pushRoute('/audio/browse?scope=following'),
          ),
        ),
      if (featured.isNotEmpty)
        SliverToBoxAdapter(
          child: AudioSeriesShelf(
            title: 'Featured series',
            seriesList: featured,
            onOpenSeries: _openSeries,
            onSeeAll: () =>
                _pushRoute('/audio/browse?scope=${state.scope.queryValue}'),
          ),
        ),
      if (recent.isNotEmpty)
        SliverToBoxAdapter(
          child: AudioSeriesShelf(
            title: 'Recently added',
            seriesList: recent,
            onOpenSeries: _openSeries,
            onSeeAll: () => _pushRoute(
              '/audio/browse?scope=${state.scope.queryValue}&sort=newest',
            ),
          ),
        ),
    ];
  }
}

class _FilterIconButton extends StatelessWidget {
  final int activeCount;
  final VoidCallback onPressed;

  const _FilterIconButton({
    required this.activeCount,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    return IconButton(
      tooltip: activeCount > 0 ? 'Filter Audio ($activeCount active)' : 'Filter Audio',
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      onPressed: onPressed,
      icon: Stack(
        clipBehavior: Clip.none,
        children: [
          Icon(
            Icons.tune_rounded,
            color: activeCount > 0 ? colorScheme.primary : tokens.onSurface,
          ),
          if (activeCount > 0)
            Positioned(
              top: -2,
              right: -2,
              child: Container(
                width: 9,
                height: 9,
                decoration: BoxDecoration(
                  color: colorScheme.primary,
                  shape: BoxShape.circle,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _ActiveFilterStrip extends StatelessWidget {
  final AudioLibraryViewState state;
  final ValueChanged<String> onRemoveLang;
  final ValueChanged<String> onRemoveTopic;
  final VoidCallback onRemoveBook;
  final VoidCallback onClearAll;

  const _ActiveFilterStrip({
    required this.state,
    required this.onRemoveLang,
    required this.onRemoveTopic,
    required this.onRemoveBook,
    required this.onClearAll,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
      child: Wrap(
        spacing: 8,
        runSpacing: 6,
        children: [
          for (final lang in state.filter.languages)
            InputChip(
              label: Text(LanguageMeta.fromCode(lang).englishName),
              onDeleted: () => onRemoveLang(lang),
            ),
          for (final topic in state.filter.topics)
            InputChip(
              label: Text(topic),
              onDeleted: () => onRemoveTopic(topic),
            ),
          if (state.filter.scriptureBook != null)
            InputChip(
              label: Text(state.filter.scriptureBook!),
              onDeleted: onRemoveBook,
            ),
          ActionChip(
            label: Text(
              'Clear all',
              style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 13),
            ),
            onPressed: onClearAll,
          ),
        ],
      ),
    );
  }
}

class _EmptyAudioState extends StatelessWidget {
  final bool hasFilters;
  final bool isFollowingScope;
  final VoidCallback onClearFilters;
  final VoidCallback onBrowseChannels;

  const _EmptyAudioState({
    required this.hasFilters,
    required this.isFollowingScope,
    required this.onClearFilters,
    required this.onBrowseChannels,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.headphones_rounded,
              size: 52,
              color: tokens.onSurfaceDisabled,
            ),
            const SizedBox(height: 14),
            Text(
              hasFilters
                  ? 'No audio matches your filters'
                  : (isFollowingScope
                      ? 'No followed channels with audio yet'
                      : 'No audio available right now'),
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              hasFilters
                  ? 'Try removing a language, topic, or Bible book filter.'
                  : (isFollowingScope
                      ? 'Follow channels to see their sermons and teachings here.'
                      : 'Pull down to refresh or check your connection.'),
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
                fontSize: 13.5,
              ),
            ),
            const SizedBox(height: 18),
            if (hasFilters)
              FilledButton(
                onPressed: onClearFilters,
                child: const Text('Reset filters'),
              )
            else if (isFollowingScope)
              FilledButton(
                onPressed: onBrowseChannels,
                child: const Text('Browse channels'),
              ),
          ],
        ),
      ),
    );
  }
}

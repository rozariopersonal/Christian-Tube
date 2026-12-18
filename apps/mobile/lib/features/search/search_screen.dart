import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/analytics/analytics_service.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/layout/shell_back_handler.dart';
import '../../core/models/short.dart';
import '../../core/models/video.dart';
import '../../core/theme/app_tokens.dart';
import '../../shared/ui/pill_search_field.dart';
import '../../shared/ui/search_layout.dart';
import '../../shared/ui/search_video_card.dart';
import '../../shared/ui/video_card.dart';
import '../playlists/services/playlist_service.dart';
import '../playlists/services/watch_later_service.dart';
import '../sermon_moments/controllers/moment_search_controller.dart';
import '../sermon_moments/models/moment_playback_context.dart';
import '../sermon_moments/services/search_history_service.dart';
import '../sermon_moments/widgets/moment_search_body.dart';
import '../sermon_moments/widgets/search_history_list.dart';
import '../watch/controllers/video_queue_controller.dart';
import 'controllers/search_history_controller.dart';
import 'services/moment_mode_preference.dart';
import 'controllers/video_search_controller.dart';
import 'models/video_search_models.dart';
import 'widgets/search_chip_button.dart';
import 'widgets/search_empty_states.dart';
import 'widgets/search_filter_bar.dart';
import 'widgets/search_selection_bar.dart';
import 'widgets/search_shimmer_loading.dart';
import 'widgets/search_short_card.dart';

/// Thin assembler for Video & Shorts search opened from `VideoFeedScreen`
/// or `ShortsFeedScreen`.
class SearchScreen extends StatefulWidget {
  final VideoSearchFilter initialFilter;
  @visibleForTesting
  final VideoSearchController? controller;
  @visibleForTesting
  final WatchLaterService? watchLaterService;
  @visibleForTesting
  final PlaylistService? playlistService;
  @visibleForTesting
  final VideoQueueController? queueController;
  @visibleForTesting
  final MomentSearchController? momentController;
  @visibleForTesting
  final SearchHistoryController? historyController;

  const SearchScreen({
    super.key,
    this.initialFilter = VideoSearchFilter.all,
    this.controller,
    this.watchLaterService,
    this.playlistService,
    this.queueController,
    this.momentController,
    this.historyController,
  });

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  late final VideoSearchController _controller;
  late final bool _ownsController;
  final TextEditingController _textController = TextEditingController();
  final FocusNode _focusNode = FocusNode();
  final ScrollController _scrollController = ScrollController();

  VoidCallback? _removeBackInterceptor;
  SearchBulkAction? _activeBulkAction;

  late final MomentSearchController _moments;
  late final SearchHistoryController _history;
  bool _momentMode = false;

  WatchLaterService get _watchLater =>
      widget.watchLaterService ?? WatchLaterService.instance;
  PlaylistService get _playlists =>
      widget.playlistService ?? PlaylistService.instance;
  VideoQueueController get _queue =>
      widget.queueController ?? VideoQueueController.instance;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ??
        VideoSearchController(initialFilter: widget.initialFilter);
    _controller.addListener(_onControllerChanged);
    _scrollController.addListener(_onScroll);
    _moments = widget.momentController ?? MomentSearchController();
    _history = widget.historyController ?? SearchHistoryController();
    _moments.addListener(_rebuild);
    _history.addListener(_rebuild);
    _textController.addListener(_rebuild);
    _history.load();
    if (widget.initialFilter == VideoSearchFilter.all) {
      const MomentModePreference().load().then(_applyStoredMode);
    }
    _syncBackInterceptor();
  }

  void _rebuild() {
    if (mounted) setState(() {});
  }

  void _applyStoredMode(bool stored) {
    if (!mounted || stored == _momentMode) return;
    setState(() => _momentMode = stored);
    _history.setScope(_scope);
  }

  SearchHistoryScope get _scope =>
      _momentMode ? SearchHistoryScope.moments : SearchHistoryScope.video;

  void _setMomentMode(bool on) {
    if (_momentMode == on) return;
    setState(() => _momentMode = on);
    const MomentModePreference().save(on);
    _history.setScope(_scope);
    _scrollToTop();
    final text = _textController.text.trim();
    if (on && text.isNotEmpty && _moments.state.query != text) {
      _moments.search(text);
    }
  }

  @override
  void dispose() {
    _removeBackInterceptor?.call();
    _removeBackInterceptor = null;
    _controller.removeListener(_onControllerChanged);
    _textController.removeListener(_rebuild);
    _moments.removeListener(_rebuild);
    _history.removeListener(_rebuild);
    if (widget.momentController == null) _moments.dispose();
    if (widget.historyController == null) _history.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    _textController.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    _syncBackInterceptor();
    if (mounted) setState(() {});
  }

  void _syncBackInterceptor() {
    final inSelection = _controller.state.isSelectionMode;
    if (inSelection && _removeBackInterceptor == null) {
      _removeBackInterceptor = ShellBackHandler.registerInterceptor(() {
        if (_controller.state.isSelectionMode) {
          _controller.exitSelectionMode();
          return true;
        }
        return false;
      });
    } else if (!inSelection && _removeBackInterceptor != null) {
      _removeBackInterceptor?.call();
      _removeBackInterceptor = null;
    }
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    final pos = _scrollController.position;
    if (pos.pixels >= pos.maxScrollExtent - 240) {
      _controller.loadMore();
    }
  }

  void _scrollToTop() {
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(0);
    }
  }

  void _submitSearch(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return;
    AnalyticsService.instance.trackFeatureAction(
      'video_search',
      'search_query',
      metadata: {'filter': _controller.state.filter.name},
    );
    FocusScope.of(context).unfocus();
    _scrollToTop();
    _history.submit(trimmed);
    if (_momentMode) {
      _moments.search(trimmed);
    } else {
      _controller.search(trimmed);
    }
  }

  void _selectHistory(String query) {
    _fillText(query);
    _submitSearch(query);
  }

  void _fillText(String text) {
    _textController.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }

  void _openMoment(int index) {
    final st = _moments.state;
    final m = st.moments[index].moment;
    context.push(
      '/watch/${m.videoId}',
      extra: {
        'startAt': m.startSeconds,
        'momentContext': MomentPlaybackContext(
          query: st.query,
          moments: st.moments,
          index: index,
        ),
      },
    );
  }

  void _selectTopic(String topic) {
    AnalyticsService.instance.trackFeatureAction(
      'video_search',
      'search_query',
      metadata: {'filter': _controller.state.filter.name, 'topic': topic},
    );
    _textController.value = TextEditingValue(
      text: topic,
      selection: TextSelection.collapsed(offset: topic.length),
    );
    FocusScope.of(context).unfocus();
    _scrollToTop();
    _controller.search(topic);
  }

  void _clearSearch() {
    _textController.clear();
    _controller.clear();
    _moments.clear();
    _focusNode.requestFocus();
  }

  void _selectFilter(VideoSearchFilter next) {
    _scrollToTop();
    if (_momentMode) _setMomentMode(false);
    _controller.selectFilter(next, currentInputText: _textController.text);
  }

  void _selectSort(VideoSearchSort next) {
    _scrollToTop();
    _controller.selectSort(next, currentInputText: _textController.text);
  }

  void _openVideo(Video video) {
    context.push('/watch/${video.id}', extra: {'video': video});
  }

  void _openShort(List<Short> shorts, int index) {
    final target = shorts[index];
    context.push(
      '/shorts?id=${Uri.encodeComponent(target.id)}',
      extra: {
        'shortId': target.id,
        'initialShorts': shorts,
        'initialIndex': index,
      },
    );
  }

  void _playVideosQueue(List<Video> videos) {
    if (videos.isEmpty) return;
    _queue.setQueue(videos, initialIndex: 0);
    final first = videos.first;
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      router.push(
        '/watch/${first.id}',
        extra: {
          'video': first,
          'playNow': true,
        },
      );
    }
  }

  void _handlePlayAll() {
    final videos = _controller.state.videos;
    if (videos.isEmpty) return;
    _playVideosQueue(videos);
  }

  void _handleBulkPlayNow() {
    if (_activeBulkAction != null) return;
    final selected = _controller.state.selectedVideos;
    if (selected.isEmpty) return;
    _controller.exitSelectionMode();
    _playVideosQueue(selected);
  }

  Future<void> _handleBulkWatchLater() async {
    if (_activeBulkAction != null) return;
    final selected = _controller.state.selectedVideos;
    if (selected.isEmpty) return;

    setState(() => _activeBulkAction = SearchBulkAction.watchLater);
    try {
      var savedCount = 0;
      for (final video in selected) {
        if (!_watchLater.isWatchLater(video.id)) {
          final saved = await _watchLater.toggleWatchLater(video);
          if (saved) savedCount++;
        }
      }
      if (!mounted) return;
      _controller.exitSelectionMode();
      final msg = savedCount == 0
          ? 'Already in Watch Later'
          : 'Saved $savedCount video${savedCount == 1 ? '' : 's'} to Watch Later';
      _showSnack(msg);
    } catch (_) {
      if (!mounted) return;
      _showSnack('Could not update Watch Later. Please try again.');
    } finally {
      if (mounted) {
        setState(() => _activeBulkAction = null);
      }
    }
  }

  Future<void> _handleBulkCreatePlaylist() async {
    if (_activeBulkAction != null) return;
    final selected = _controller.state.selectedVideos;
    if (selected.isEmpty) return;

    final title = await showCreatePlaylistPrompt(
      context,
      initialTitle: _controller.state.submittedQuery,
      videoCount: selected.length,
    );
    if (!mounted || title == null || title.trim().isEmpty) return;

    setState(() => _activeBulkAction = SearchBulkAction.createPlaylist);
    try {
      await _playlists.createPlaylistWithVideos(
        title.trim(),
        videos: selected,
      );
      if (!mounted) return;
      _controller.exitSelectionMode();
      _showSnack(
        'Created "${title.trim()}" with ${selected.length} video${selected.length == 1 ? '' : 's'}',
      );
    } catch (_) {
      if (!mounted) return;
      _showSnack('Could not create playlist. Please try again.');
    } finally {
      if (mounted) {
        setState(() => _activeBulkAction = null);
      }
    }
  }

  void _showSnack(String message) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    messenger?.hideCurrentSnackBar();
    messenger?.showSnackBar(
      SnackBar(
        content: Text(message),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 2),
      ),
    );
  }

  double _videoGridMainAxisExtent(BuildContext context, double maxWidth) {
    final crossAxisCount = math.max(
      1,
      (maxWidth / (GridExtents.feed * 1.15)).ceil(),
    );
    final tileWidth =
        (maxWidth - 24 - (crossAxisCount - 1) * 12) / crossAxisCount;
    final thumbHeight = tileWidth * 9 / 16;
    final textScale = MediaQuery.textScalerOf(context).scale(1.0);
    // Title (2 lines) + spacing + metadata row + options/selection padding breathing room
    final footerHeight = (112.0 * textScale).clamp(112.0, 220.0);
    return thumbHeight + footerHeight;
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final state = _controller.state;
    final showSelectionBar = state.isSelectionMode &&
        state.filter != VideoSearchFilter.shorts &&
        state.videos.isNotEmpty;

    return Scaffold(
      backgroundColor: tokens.background,
      bottomNavigationBar: showSelectionBar
          ? SearchSelectionBar(
              selectedCount: state.selectedVideoIds.length,
              activeAction: _activeBulkAction,
              onPlayNow: _handleBulkPlayNow,
              onWatchLater: _handleBulkWatchLater,
              onCreatePlaylist: _handleBulkCreatePlaylist,
            )
          : null,
      body: SafeArea(
        bottom: false,
        child: SearchLayout(
          docked: _momentMode
              ? _moments.state.status != MomentSearchStatus.idle
              : state.hasSearched,
          keyboardVisible: MediaQuery.viewInsetsOf(context).bottom > 0,
          maxWidth: kContentMaxWidth,
          padding: const EdgeInsets.only(top: 10, bottom: 8),
          field: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: PillSearchField(
              key: const ValueKey('media-search-field'),
              controller: _textController,
              focusNode: _focusNode,
              onSubmitted: _submitSearch,
              onClear: _clearSearch,
              hintText: _momentMode
                  ? 'Search sermon moments…'
                  : switch (state.filter) {
                      VideoSearchFilter.shorts => 'Search shorts...',
                      VideoSearchFilter.videos => 'Search videos...',
                      VideoSearchFilter.all => 'Search videos and shorts...',
                    },
            ),
          ),
          controls: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SearchFilterBar(
                selectedFilter: state.filter,
                selectedSort: state.sort,
                onSelectFilter: _selectFilter,
                onSelectSort: _selectSort,
                momentsSelected: _momentMode,
                onToggleMoments: () => _setMomentMode(!_momentMode),
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => context.push('/sermon-moments'),
                  icon: const Icon(Icons.graphic_eq_rounded, size: 18),
                  label: const Text('Search sermon moments'),
                ),
              ),
              if (state.isRefreshing)
                LinearProgressIndicator(
                  minHeight: 2,
                  color: context.accent,
                  backgroundColor: tokens.surfaceVariant,
                ),
              if (showSelectionBar)
                SearchSelectionHeader(
                  selectedCount: state.selectedVideoIds.length,
                  allSelected: state.allVideosSelected,
                  onToggleSelectAll: _controller.toggleSelectAllVideos,
                  onCancel: _controller.exitSelectionMode,
                ),
            ],
          ),
          body: _momentMode ? _buildMomentBody() : _buildBody(context, state),
        ),
      ),
    );
  }

  Widget _buildBody(BuildContext context, VideoSearchState state) {
    if (state.isLoading && !state.hasResultsForActiveTab) {
      return Semantics(
        liveRegion: true,
        excludeSemantics: true,
        label: 'Searching videos',
        child: SearchShimmerLoading(filter: state.filter),
      );
    }

    if (state.errorMessage != null && !state.hasResultsForActiveTab) {
      return SearchErrorState(
        message: state.errorMessage!,
        onRetry: () => _controller.search(
          _textController.text.trim().isNotEmpty
              ? _textController.text
              : state.submittedQuery,
        ),
      );
    }

    if (!state.hasSearched) {
      final items = _history.suggestions(_textController.text);
      if (items.isEmpty) return SearchIdleState(onSelectTopic: _selectTopic);
      return _historyList(
        title: 'Recent searches',
        items: items,
        tip: _textController.text.trim().isEmpty
            ? 'Tip: turn on Moments to find the exact minute a topic is preached.'
            : null,
      );
    }

    if (!state.hasResultsForActiveTab) {
      return SearchNoResultsState(
        query: state.submittedQuery,
        activeFilter: state.filter,
        onTryAll: () => _selectFilter(VideoSearchFilter.all),
        onClear: _clearSearch,
      );
    }

    return RefreshIndicator(
      onRefresh: _controller.refresh,
      child: MaxWidthBox(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final isCompact = ScreenClass.of(context).isCompact;
            return CustomScrollView(
              controller: _scrollController,
              physics: const AlwaysScrollableScrollPhysics(),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              slivers: [
                if (state.filter == VideoSearchFilter.shorts)
                  ..._buildShortsGridSlivers(state)
                else ...[
                  if (state.filter == VideoSearchFilter.all &&
                      state.shorts.isNotEmpty)
                    ..._buildShortsShelfSlivers(state),
                  if (state.videos.isNotEmpty)
                    ..._buildVideosSlivers(
                      context,
                      state,
                      isCompact: isCompact,
                      maxWidth: constraints.maxWidth,
                    ),
                ],
                _buildFooterSliver(state),
                const SliverPadding(padding: EdgeInsets.only(bottom: 28)),
              ],
            );
          },
        ),
      ),
    );
  }

  static const List<String> _momentIdeas = [
    'Why do Christians suffer?',
    'Walking in the Spirit',
    'Fear of death',
  ];

  Widget _historyList({
    required String title,
    required List<String> items,
    List<String> tryAsking = const [],
    String? tip,
  }) {
    return SearchHistoryList(
      title: title,
      items: items,
      prefix: _textController.text,
      tryAsking: tryAsking,
      tip: tip,
      onSelect: _selectHistory,
      onFill: _fillText,
      onRemove: _history.remove,
      onClearAll: _history.clear,
    );
  }

  Widget _buildMomentBody() {
    final st = _moments.state;
    if (st.status == MomentSearchStatus.idle) {
      return _historyList(
        title: 'Recent moment searches',
        items: _history.suggestions(_textController.text),
        tryAsking: _momentIdeas,
      );
    }
    return MomentSearchBody(
      state: st,
      onPlay: _openMoment,
      onResultClick: (ranked) => _moments.trackResultClick(
        rank: ranked.rank,
        score: ranked.moment.score,
        videoId: ranked.moment.videoId,
      ),
      onRetry: _moments.retry,
      onSearchVideos: () {
        final q = _textController.text.trim();
        _setMomentMode(false);
        if (q.isNotEmpty) _controller.search(q);
      },
    );
  }

  List<Widget> _buildShortsShelfSlivers(VideoSearchState state) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final shorts = state.shorts;

    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'SHORTS',
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.6,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
              if (shorts.length > 3 && !state.isSelectionMode)
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'See all',
                  outlined: true,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  onTap: () => _selectFilter(VideoSearchFilter.shorts),
                ),
            ],
          ),
        ),
      ),
      SliverToBoxAdapter(
        child: SizedBox(
          height: 196,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            itemCount: shorts.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (context, index) => SizedBox(
              width: 126,
              child: SearchShortCard(
                short: shorts[index],
                dimmed: state.isSelectionMode,
                onTap: () => _openShort(shorts, index),
              ),
            ),
          ),
        ),
      ),
    ];
  }

  List<Widget> _buildShortsGridSlivers(VideoSearchState state) {
    final shorts = state.shorts;
    return [
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
        sliver: SliverGrid(
          delegate: SliverChildBuilderDelegate(
            (context, index) => SearchShortCard(
              short: shorts[index],
              onTap: () => _openShort(shorts, index),
            ),
            childCount: shorts.length,
          ),
          gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
            maxCrossAxisExtent: 180,
            crossAxisSpacing: 10,
            mainAxisSpacing: 12,
            childAspectRatio: 9 / 14,
          ),
        ),
      ),
    ];
  }

  List<Widget> _buildVideosSlivers(
    BuildContext context,
    VideoSearchState state, {
    required bool isCompact,
    required double maxWidth,
  }) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final videos = state.videos;
    final selectedSet = state.selectedVideoIds.toSet();
    final headerLabel = state.filter == VideoSearchFilter.all
        ? 'VIDEOS'
        : '${videos.length} VIDEO${videos.length == 1 ? '' : 'S'}';

    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 14, 12, 8),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 8,
            children: [
              Text(
                headerLabel,
                style: theme.textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              if (!state.isSelectionMode)
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: 'Play all',
                      icon: Icons.play_arrow_rounded,
                      selected: true,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      onTap: _handlePlayAll,
                    ),
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: 'Select',
                      outlined: true,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      onTap: () => _controller.enterSelectionMode(),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
      if (isCompact)
        SliverList(
          delegate: SliverChildBuilderDelegate(
            (context, index) {
              final video = videos[index];
              final isSelected = selectedSet.contains(video.id);
              return SearchVideoCard(
                video: video,
                isSelectionMode: state.isSelectionMode,
                isSelected: isSelected,
                onTap: state.isSelectionMode
                    ? () => _controller.toggleVideoSelection(video.id)
                    : () => _openVideo(video),
                onLongPress: state.isSelectionMode
                    ? null
                    : () => _controller.enterSelectionMode(
                          initialVideoId: video.id,
                        ),
              );
            },
            childCount: videos.length,
          ),
        )
      else
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          sliver: SliverGrid(
            delegate: SliverChildBuilderDelegate(
              (context, index) {
                final video = videos[index];
                final isSelected = selectedSet.contains(video.id);
                return _SelectableVideoGridItem(
                  video: video,
                  isSelectionMode: state.isSelectionMode,
                  isSelected: isSelected,
                  onTap: state.isSelectionMode
                      ? () => _controller.toggleVideoSelection(video.id)
                      : () => _openVideo(video),
                  onLongPress: state.isSelectionMode
                      ? null
                      : () => _controller.enterSelectionMode(
                            initialVideoId: video.id,
                          ),
                );
              },
              childCount: videos.length,
            ),
            gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: GridExtents.feed * 1.15,
              crossAxisSpacing: 12,
              mainAxisSpacing: 16,
              mainAxisExtent: _videoGridMainAxisExtent(context, maxWidth),
            ),
          ),
        ),
    ];
  }

  Widget _buildFooterSliver(VideoSearchState state) {
    if (state.isLoadingMore) {
      return const SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 16),
          child: Center(
            child: SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(strokeWidth: 2.5),
            ),
          ),
        ),
      );
    }

    if (state.loadMoreError != null) {
      return SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Column(
            children: [
              Text(
                state.loadMoreError!,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: context.tokens.onSurfaceMuted,
                    ),
              ),
              const SizedBox(height: 8),
              SearchChipButton(
                useOnboardingStyle: true,
                label: 'Retry',
                icon: Icons.refresh_rounded,
                outlined: true,
                onTap: _controller.loadMore,
              ),
            ],
          ),
        ),
      );
    }

    return const SliverToBoxAdapter(child: SizedBox.shrink());
  }
}

class _SelectableVideoGridItem extends StatelessWidget {
  final Video video;
  final bool isSelectionMode;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;

  const _SelectableVideoGridItem({
    required this.video,
    required this.isSelectionMode,
    required this.isSelected,
    required this.onTap,
    this.onLongPress,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return GestureDetector(
      onLongPress: onLongPress,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 140),
        padding: EdgeInsets.all(isSelectionMode ? 6 : 0),
        decoration: isSelectionMode
            ? BoxDecoration(
                color: isSelected
                    ? context.accent.withValues(alpha: 0.10)
                    : tokens.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: isSelected ? context.accent : tokens.surfaceBorder,
                  width: isSelected ? 1.5 : 1,
                ),
              )
            : null,
        child: Stack(
          children: [
            VideoGridCard(
              video: video,
              onTap: onTap,
              showOptionsButton: !isSelectionMode,
            ),
            if (isSelectionMode)
              Positioned(
                top: 8,
                left: 8,
                child: IgnorePointer(
                  child: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: isSelected
                          ? context.accent
                          : tokens.scrim.withValues(alpha: 0.65),
                      shape: BoxShape.circle,
                      border: Border.all(color: tokens.onScrim, width: 1.5),
                    ),
                    child: isSelected
                        ? Icon(
                            Icons.check_rounded,
                            size: 15,
                            color: tokens.onScrim,
                          )
                        : null,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

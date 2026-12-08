import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/content_filter_bar.dart';
import '../../../shared/ui/content_filter_sheet.dart';
import '../../auth/auth_service.dart';
import '../controllers/audio_library_controller.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_channel_grid.dart';
import '../widgets/audio_search_delegate.dart';
import '../widgets/audio_series_grid.dart';
import '../widgets/audio_series_list_section.dart';
import '../widgets/playback_queue_sheet.dart';

/// Dedicated section subpage pushed from the Audio Hub (`/audio/youtube`,
/// `/audio/archive`, `/audio/songs`).
///
/// Maintains independent section-local filter state (`category`, `status`,
/// `channelSort`) and survives deep links / web refreshes when `extra == null`
/// by falling back to [AudioLibraryController.shared].
class AudioSectionScreen extends StatefulWidget {
  final AudioFormat format;
  final AudioLibraryController? controller;

  const AudioSectionScreen({
    super.key,
    required this.format,
    this.controller,
  });

  @override
  State<AudioSectionScreen> createState() => _AudioSectionScreenState();
}

class _AudioSectionScreenState extends State<AudioSectionScreen> {
  final ScrollController _scrollController = ScrollController();
  late final AudioLibraryController _controller;

  String _selectedCategory = 'All';
  String _statusFilter = 'all';
  bool _curatedOnly = false;
  AudioChannelSort _channelSort = AudioChannelSort.mostTracks;

  @override
  void initState() {
    super.initState();
    _controller = widget.controller ?? AudioLibraryController.shared;
    _controller.refreshLocalStatus();
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  String get _title {
    switch (widget.format) {
      case AudioFormat.youtube:
        return 'YouTube Audio';
      case AudioFormat.archive:
        return 'Archive';
      case AudioFormat.songs:
        return 'Songs';
    }
  }

  String get _itemNoun {
    switch (widget.format) {
      case AudioFormat.youtube:
        return 'Channels';
      case AudioFormat.archive:
        return 'Series';
      case AudioFormat.songs:
        return 'Albums';
    }
  }

  int get _activeFilterCount {
    var count = _statusFilter != 'all' ? 1 : 0;
    if (widget.format == AudioFormat.archive && _selectedCategory != 'All') {
      count++;
    }
    if ((widget.format == AudioFormat.youtube ||
            widget.format == AudioFormat.songs) &&
        _curatedOnly) {
      count++;
    }
    return count;
  }

  bool get _hasAnySectionModification =>
      _activeFilterCount > 0 ||
      (widget.format == AudioFormat.youtube &&
          _channelSort != AudioChannelSort.mostTracks);

  void _scrollToTop() {
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(0);
    }
  }

  void _resetFilters() {
    _scrollToTop();
    setState(() {
      _selectedCategory = 'All';
      _statusFilter = 'all';
      _curatedOnly = false;
      _channelSort = AudioChannelSort.mostTracks;
    });
  }

  Future<void> _openFilterSheet() async {
    final result = await ContentFilterSheet.show(
      context,
      itemNoun: _itemNoun,
      statusOptions: FilterStatusOption.audioDefaults,
      initialStatus: _statusFilter,
      categories: widget.format == AudioFormat.archive
          ? AudioLibraryController.categories
          : const [],
      initialCategory: _selectedCategory,
      channels: null,
    );
    if (result == null || !mounted) return;
    _scrollToTop();
    setState(() {
      _statusFilter = result.status;
      if (widget.format == AudioFormat.archive) {
        _selectedCategory = result.category;
      }
    });
  }

  Future<void> _openSearch(AudioLibraryViewState state) async {
    final selected = await showSearch<AudioSeries?>(
      context: context,
      delegate: AudioSearchDelegate(state.eligibleSearchSeries),
    );
    if (selected == null || !mounted) return;
    await _openSeries(selected);
  }

  Future<void> _openSeries(AudioSeries series) async {
    await context.push('/audio/series/${series.id}', extra: series);
    if (mounted) {
      _controller.refreshLocalStatus();
    }
  }

  List<FilterQuickChip> _buildQuickChips() {
    switch (widget.format) {
      case AudioFormat.youtube:
        const sortTabs = [
          (AudioChannelSort.mostTracks, 'Most Tracks'),
          (AudioChannelSort.newest, 'Newest'),
          (AudioChannelSort.name, 'A–Z'),
        ];
        return [
          FilterQuickChip(
            id: 'curated',
            label: 'Curated',
            icon: _curatedOnly
                ? Icons.video_collection_rounded
                : Icons.video_collection_outlined,
            selected: _curatedOnly,
            onTap: () {
              _scrollToTop();
              setState(() => _curatedOnly = !_curatedOnly);
            },
          ),
          for (final entry in sortTabs)
            FilterQuickChip(
              id: entry.$1.name,
              label: entry.$2,
              selected: _channelSort == entry.$1 &&
                  _statusFilter == 'all' &&
                  !_curatedOnly,
              onTap: () {
                _scrollToTop();
                setState(() => _channelSort = entry.$1);
              },
            ),
        ];
      case AudioFormat.archive:
        return [
          for (final cat in AudioLibraryController.categories.skip(1))
            FilterQuickChip(
              id: cat,
              label: cat,
              selected: _selectedCategory == cat,
              onTap: () {
                _scrollToTop();
                setState(() {
                  _selectedCategory = _selectedCategory == cat ? 'All' : cat;
                });
              },
            ),
        ];
      case AudioFormat.songs:
        const statusQuick = [
          ('downloaded', 'Downloaded'),
          ('in_progress', 'In Progress'),
        ];
        return [
          FilterQuickChip(
            id: 'curated',
            label: 'Curated',
            icon: _curatedOnly
                ? Icons.video_collection_rounded
                : Icons.video_collection_outlined,
            selected: _curatedOnly,
            onTap: () {
              _scrollToTop();
              setState(() => _curatedOnly = !_curatedOnly);
            },
          ),
          for (final entry in statusQuick)
            FilterQuickChip(
              id: entry.$1,
              label: entry.$2,
              selected: _statusFilter == entry.$1,
              onTap: () {
                _scrollToTop();
                setState(() {
                  _statusFilter = _statusFilter == entry.$1 ? 'all' : entry.$1;
                });
              },
            ),
        ];
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ListenableBuilder(
      listenable: Listenable.merge([
        _controller,
        AuthService(),
      ]),
      builder: (context, _) {
        final state = _controller.state;
        final filtered = state.seriesForSection(
          widget.format,
          category: _selectedCategory,
          status: _statusFilter,
          sort: _channelSort,
          curatedOnly: _curatedOnly,
        );

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            titleSpacing: 16,
            backgroundColor: tokens.background,
            elevation: 0,
            title: Text(
              _title,
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
                color: tokens.onSurface,
              ),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.search_rounded),
                color: tokens.onSurfaceMuted,
                tooltip: 'Search audio',
                onPressed: state.isLoading && state.seriesList.isEmpty
                    ? null
                    : () => _openSearch(state),
              ),
              ListenableBuilder(
                listenable: AudioPlayerController.instance,
                builder: (ctx, _) {
                  final playerState = AudioPlayerController.instance.state;
                  if (playerState.queue.isEmpty) return const SizedBox.shrink();
                  return IconButton(
                    icon: Badge.count(
                      count: playerState.queue.length,
                      child: Icon(
                        Icons.queue_music_rounded,
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    tooltip: 'Playback Queue',
                    onPressed: () => showPlaybackQueueSheet(ctx, playerState),
                  );
                },
              ),
              IconButton(
                icon: const Icon(Icons.refresh_rounded),
                color: tokens.onSurfaceMuted,
                tooltip: 'Refresh',
                onPressed: () => _controller.loadData(forceRefresh: true),
              ),
            ],
            bottom: PreferredSize(
              preferredSize: const Size.fromHeight(48),
              child: ContentFilterBar(
                activeFilterCount: _activeFilterCount,
                onOpenFilters: _openFilterSheet,
                isAllSelected: !_hasAnySectionModification,
                onSelectAll: _resetFilters,
                quickChips: _buildQuickChips(),
              ),
            ),
          ),
          body: Column(
            children: [
              if (state.isLoading)
                LinearProgressIndicator(
                  minHeight: 2,
                  color: tokens.accent,
                  backgroundColor: tokens.surfaceVariant,
                ),
              Expanded(
                child: RefreshIndicator(
                  color: tokens.accent,
                  onRefresh: () => _controller.loadData(forceRefresh: true),
                  child: SingleChildScrollView(
                    controller: _scrollController,
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: MaxWidthBox(
                      child: ListenableBuilder(
                        listenable: AudioPlayerController.instance,
                        builder: (context, _) {
                          final activeSeriesId = AudioPlayerController
                              .instance.state.currentTrack?.seriesId;
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildSectionBody(
                                state,
                                filtered,
                                activeSeriesId,
                              ),
                              const SizedBox(height: 100),
                            ],
                          );
                        },
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildSectionBody(
    AudioLibraryViewState state,
    List<AudioSeries> filtered,
    String? activeSeriesId,
  ) {
    if (state.isLoading && state.seriesList.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 64),
        child: Center(
          child: CircularProgressIndicator(color: context.tokens.accent),
        ),
      );
    }

    if (widget.format == AudioFormat.youtube) {
      return AudioChannelGrid(
        state: state,
        activeSeriesId: activeSeriesId,
        seriesOverride: filtered,
        showResetOverride: _statusFilter != 'all',
        onReset: _resetFilters,
        onSubscribe: () => context.push('/channels'),
        onOpenSeries: _openSeries,
      );
    }

    if (widget.format == AudioFormat.archive &&
        _selectedCategory == 'All' &&
        _statusFilter == 'all' &&
        filtered.isNotEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: _buildArchiveCategorySections(
          filtered,
          activeSeriesId,
        ),
      );
    }

    return AudioSeriesGrid(
      state: state,
      activeSeriesId: activeSeriesId,
      seriesOverride: filtered,
      titleOverride: widget.format == AudioFormat.songs
          ? 'Song Collections'
          : (_selectedCategory == 'All' ? 'All Series' : _selectedCategory),
      showResetOverride: _hasAnySectionModification,
      onReset: _resetFilters,
      onOpenSeries: _openSeries,
    );
  }

  List<Widget> _buildArchiveCategorySections(
    List<AudioSeries> series,
    String? activeSeriesId,
  ) {
    const sectionOrder = [
      'Bible Survey',
      'Foundations',
      'Discipleship',
      'Christian Living',
      'Daily Devotions',
      'Verse By Verse',
      'Family & Home',
      'The Church',
      'Conferences',
    ];
    final grouped = <String, List<AudioSeries>>{};
    for (final s in series) {
      final cat = s.category.isNotEmpty ? s.category : 'Archive';
      grouped.putIfAbsent(cat, () => []).add(s);
    }

    final sections = <Widget>[];
    void addSection(String title, List<AudioSeries> list) {
      if (list.isEmpty) return;
      sections.add(
        AudioSeriesListSection(
          title: '$title (${list.length})',
          seriesList: list,
          activeSeriesId: activeSeriesId,
          maxItems: 5,
          onSeeAll: () {
            _scrollToTop();
            setState(() => _selectedCategory = title);
          },
          onOpenSeries: _openSeries,
        ),
      );
      sections.add(const SizedBox(height: 24));
    }

    for (final cat in sectionOrder) {
      final list = grouped[cat];
      if (list != null) addSection(cat, list);
    }
    for (final entry in grouped.entries) {
      if (!sectionOrder.contains(entry.key) && entry.value.isNotEmpty) {
        addSection(entry.key, entry.value);
      }
    }
    return sections;
  }
}

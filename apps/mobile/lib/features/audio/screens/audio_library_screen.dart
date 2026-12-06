import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/language_meta.dart';
import '../controllers/audio_library_controller.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_category_chips.dart';
import '../widgets/audio_channel_grid.dart';
import '../widgets/audio_continue_listening_card.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_series_grid.dart';
import '../widgets/audio_series_list_section.dart';
import '../widgets/audio_series_list_tile.dart';
import '../widgets/playback_queue_sheet.dart';

/// Main Audio tab screen — browse YouTube channels, Archive series, and Songs
/// with real-time inline search, unified divider-separated lists, and language filtering.
class AudioLibraryScreen extends StatefulWidget {
  final LibraryLanguagesController? langController;
  @visibleForTesting
  final AudioLibraryController? controller;

  const AudioLibraryScreen({
    super.key,
    this.langController,
    this.controller,
  });

  @override
  State<AudioLibraryScreen> createState() => _AudioLibraryScreenState();
}

class _AudioLibraryScreenState extends State<AudioLibraryScreen> {
  static const int _archivePreviewLimit = 5;

  late final AudioLibraryController _controller;
  final TextEditingController _searchController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _controller = widget.controller ??
        AudioLibraryController(
          langController: widget.langController,
        );
  }

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    if (widget.controller == null) {
      _controller.dispose();
    }
    super.dispose();
  }

  void _scrollToTop() {
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(0);
    }
  }

  void _selectFormat(AudioFormat format) {
    _controller.selectFormat(format);
    _scrollToTop();
  }

  void _selectCategory(String category) {
    _controller.selectCategory(category);
    _scrollToTop();
  }

  void _openSeries(AudioSeries series) {
    context.push('/audio/series/${series.id}', extra: series);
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
          appBar: AppBar(
            automaticallyImplyLeading: false,
            backgroundColor: tokens.background,
            elevation: 0,
            title: Text(
              'Audio Library',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
                color: tokens.onSurface,
              ),
            ),
            actions: [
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
                icon: const Icon(Icons.refresh),
                color: tokens.onSurfaceMuted,
                tooltip: 'Refresh Library',
                onPressed: () => _controller.loadData(forceRefresh: true),
              ),
            ],
          ),
          body: state.isLoading
              ? const Center(child: CircularProgressIndicator())
              : Column(
                  children: [
                    // Sticky Header Controls
                    Container(
                      color: tokens.background,
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: MaxWidthBox(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // 1. Search Bar
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 20),
                              child: AudioSearchBar(
                                controller: _searchController,
                                onChanged: _controller.setSearchQuery,
                                onClear: () {
                                  _controller.clearSearch();
                                  FocusScope.of(context).unfocus();
                                },
                              ),
                            ),

                            // 2. Format Toggle Pills (YouTube first & default, Archive, Songs)
                            if (!state.isSearching) ...[
                              const SizedBox(height: 12),
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 20),
                                child: _FormatTogglePills(
                                  selected: state.selectedFormat,
                                  onSelected: _selectFormat,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),

                    // Scrollable Body Content
                    Expanded(
                      child: RefreshIndicator(
                        onRefresh: () => _controller.loadData(forceRefresh: true),
                        child: SingleChildScrollView(
                          controller: _scrollController,
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: MaxWidthBox(
                            child: ListenableBuilder(
                              listenable: AudioPlayerController.instance,
                              builder: (context, _) {
                                final activeSeriesId = AudioPlayerController
                                    .instance.state.currentTrack?.seriesId;
                                return Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    _buildContent(
                                      context,
                                      theme,
                                      tokens,
                                      state,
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

  Widget _buildContent(
    BuildContext context,
    ThemeData theme,
    AppTokens tokens,
    AudioLibraryViewState state,
    String? activeSeriesId,
  ) {
    // A. SEARCH RESULTS MODE
    if (state.isSearching) {
      final results = state.searchResults;
      return AudioSeriesListSection(
        title: 'Search Results (${results.length})',
        seriesList: results,
        activeSeriesId: activeSeriesId,
        onOpenSeries: _openSeries,
        onReset: () {
          _searchController.clear();
          _controller.clearSearch();
        },
        resetLabel: 'Clear Search',
        subtitleBuilder: (series) {
          final trackLabel =
              AudioSeriesListTile.formatTrackCount(series.trackCount);
          final parts = <String>[
            trackLabel,
            if (series.category.isNotEmpty) series.category,
            if (series.language.isNotEmpty)
              LanguageMeta.fromCode(series.language).shortLabel,
          ];
          return parts.join(' · ');
        },
        emptyWidget: Center(
          child: Padding(
            padding: const EdgeInsets.all(40),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.search_off_rounded,
                  size: 48,
                  color: tokens.onSurfaceMuted,
                ),
                const SizedBox(height: 12),
                Text(
                  'No audio series found for "${state.searchQuery}"',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    // B. YOUTUBE — dedicated subscribed-channel list.
    if (state.selectedFormat == AudioFormat.youtube) {
      return _buildYouTubeContent(state, activeSeriesId);
    }

    // C. ARCHIVE / SONGS HOME
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Category Filter Chips (Only for Archive mode)
        if (state.selectedFormat == AudioFormat.archive) ...[
          AudioCategoryChips(
            categories: AudioLibraryController.categories,
            selected: state.selectedCategory,
            onSelected: _selectCategory,
          ),
          const SizedBox(height: 16),
        ],

        // When a specific category is filtered, show full category list
        if (state.selectedCategory != 'All') ...[
          AudioSeriesGrid(
            state: state,
            activeSeriesId: activeSeriesId,
            onReset: _controller.resetFilters,
            onOpenSeries: _openSeries,
          ),
        ] else ...[
          // Continue Listening Card
          if (state.lastPlayedTrack != null) ...[
            AudioContinueListeningCard(
              track: state.lastPlayedTrack!,
              savedSeconds: state.lastPlayedSeconds,
            ),
            const SizedBox(height: 20),
          ],

          // Grouped YouTube-style sections per category for Archive, or flat list for Songs
          if (state.selectedFormat == AudioFormat.archive)
            ..._buildCategorySections(state, activeSeriesId)
          else
            AudioSeriesGrid(
              state: state,
              activeSeriesId: activeSeriesId,
              onReset: _controller.resetFilters,
              onOpenSeries: _openSeries,
            ),
        ],
      ],
    );
  }

  List<Widget> _buildCategorySections(
    AudioLibraryViewState state,
    String? activeSeriesId,
  ) {
    final categorized = state.seriesByCategory;
    final sections = <Widget>[];

    // Priority ordering for category sections
    const sectionOrder = [
      'Bible Survey',
      'Verse By Verse',
      'Foundations',
      'Discipleship',
      'Christian Living',
      'Daily Devotions',
      'Family & Home',
      'The Church',
      'Conferences',
      'Multilingual',
      'Archive',
    ];

    void addCategorySection(String cat, List<AudioSeries> list) {
      final totalTracks = list.fold<int>(0, (sum, s) => sum + s.trackCount);
      final hasMore = list.length > _archivePreviewLimit;
      sections.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 24),
          child: AudioSeriesListSection(
            title: '$cat (${list.length})',
            seriesList: list,
            activeSeriesId: activeSeriesId,
            maxItems: hasMore ? _archivePreviewLimit : null,
            onSeeAll: hasMore ? () => _selectCategory(cat) : null,
            totalTracksLabel: AudioSeriesListTile.formatTrackCount(totalTracks),
            onOpenSeries: _openSeries,
          ),
        ),
      );
    }

    for (final cat in sectionOrder) {
      final list = categorized[cat];
      if (list != null && list.isNotEmpty) {
        addCategorySection(cat, list);
      }
    }

    // Add any remaining categories not in priority list
    for (final entry in categorized.entries) {
      if (!sectionOrder.contains(entry.key) && entry.value.isNotEmpty) {
        addCategorySection(entry.key, entry.value);
      }
    }

    if (sections.isEmpty) {
      if (state.filteredSeries.isNotEmpty) {
        sections.add(
          AudioSeriesGrid(
            state: state,
            activeSeriesId: activeSeriesId,
            onReset: _controller.resetFilters,
            onOpenSeries: _openSeries,
          ),
        );
      } else {
        sections.add(
          AudioSeriesListSection(
            title: 'Archive (0)',
            seriesList: const [],
            onOpenSeries: _openSeries,
            onReset: !state.isAllLanguagesSelected
                ? _controller.resetFilters
                : null,
            emptyMessage: 'No series found for the selected filter.',
          ),
        );
      }
    }

    return sections;
  }

  Widget _buildYouTubeContent(
    AudioLibraryViewState state,
    String? activeSeriesId,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Keep the "resume playing" card visible on this tab too.
        if (state.lastPlayedTrack != null) ...[
          AudioContinueListeningCard(
            track: state.lastPlayedTrack!,
            savedSeconds: state.lastPlayedSeconds,
          ),
          const SizedBox(height: 20),
        ],
        // Always rendered: the list owns its empty state, including the
        // subscribe call to action when there are no subscriptions.
        AudioChannelGrid(
          state: state,
          activeSeriesId: activeSeriesId,
          onReset: _controller.resetFilters,
          onSubscribe: () => context.push('/channels'),
          onOpenSeries: _openSeries,
        ),
      ],
    );
  }
}

class _FormatTogglePills extends StatelessWidget {
  final AudioFormat selected;
  final ValueChanged<AudioFormat> onSelected;

  const _FormatTogglePills({
    required this.selected,
    required this.onSelected,
  });

  static const _tabs = [
    (AudioFormat.youtube, 'YouTube'),
    (AudioFormat.archive, 'Archive'),
    (AudioFormat.songs, 'Songs'),
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: _tabs.map((entry) {
        final format = entry.$1;
        final label = entry.$2;
        final isSelected = format == selected;

        return Semantics(
          button: true,
          selected: isSelected,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: () => onSelected(format),
              borderRadius: BorderRadius.circular(999),
              child: Ink(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                decoration: BoxDecoration(
                  color: isSelected
                      ? theme.colorScheme.primary
                      : tokens.surfaceVariant,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: isSelected
                        ? theme.colorScheme.primary
                        : tokens.surfaceBorder,
                    width: 1,
                  ),
                ),
                child: Text(
                  label,
                  style: theme.textTheme.labelLarge?.copyWith(
                    color: isSelected
                        ? theme.colorScheme.onPrimary
                        : tokens.onSurfaceMuted,
                    fontWeight: isSelected ? FontWeight.w600 : FontWeight.w500,
                  ),
                ),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }
}

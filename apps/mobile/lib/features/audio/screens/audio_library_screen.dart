import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../controllers/audio_library_controller.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_category_chips.dart';
import '../widgets/audio_category_rail.dart';
import '../widgets/audio_continue_listening_card.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_series_carousel.dart';
import '../widgets/audio_series_grid.dart';
import '../widgets/audio_channel_grid.dart';
import '../widgets/playback_queue_sheet.dart';

/// Main Audio tab screen — browse YouTube channels, Archive series, and Songs
/// with real-time inline search, horizontal category rails, and language filtering.
class AudioLibraryScreen extends StatefulWidget {
  final LibraryLanguagesController? langController;

  const AudioLibraryScreen({super.key, this.langController});

  @override
  State<AudioLibraryScreen> createState() => _AudioLibraryScreenState();
}

class _AudioLibraryScreenState extends State<AudioLibraryScreen> {
  late final AudioLibraryController _controller;
  final TextEditingController _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _controller = AudioLibraryController(
      langController: widget.langController,
    );
  }

  @override
  void dispose() {
    _searchController.dispose();
    _controller.dispose();
    super.dispose();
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
                                  onSelected: _controller.selectFormat,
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
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: MaxWidthBox(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _buildContent(context, theme, tokens, state),
                                const SizedBox(height: 100),
                              ],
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
  ) {
    // A. SEARCH RESULTS MODE
    if (state.isSearching) {
      final results = state.searchResults;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Search Results (${results.length})',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
                TextButton(
                  onPressed: () {
                    _searchController.clear();
                    _controller.clearSearch();
                  },
                  child: const Text('Clear Search'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          if (results.isEmpty)
            Center(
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
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            AudioSeriesGrid(
              state: state.copyWith(seriesList: results),
              onReset: () {
                _searchController.clear();
                _controller.clearSearch();
              },
              onOpenSeries: _openSeries,
            ),
        ],
      );
    }

    // B. YOUTUBE — dedicated subscribed-channel grid.
    if (state.selectedFormat == AudioFormat.youtube) {
      return _buildYouTubeContent(state);
    }

    // C. ARCHIVE / SONGS HOME (Featured layout directly)
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Category Filter Chips (Only for Archive mode)
        if (state.selectedFormat == AudioFormat.archive) ...[
          AudioCategoryChips(
            categories: AudioLibraryController.categories,
            selected: state.selectedCategory,
            onSelected: _controller.selectCategory,
          ),
          const SizedBox(height: 16),
        ],

        // When a specific category is filtered, show full category grid
        if (state.selectedCategory != 'All') ...[
          AudioSeriesGrid(
            state: state,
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

          // Featured Carousel
          if (state.isAllLanguagesSelected && state.filteredSeries.isNotEmpty && state.selectedFormat != AudioFormat.youtube) ...[
            AudioSeriesCarousel(
              seriesList: state.filteredSeries,
              onTapSeries: _openSeries,
            ),
            const SizedBox(height: 20),
          ],

          // Horizontal Rails per Category (Eliminates massive vertical scroll)
          if (state.selectedFormat == AudioFormat.archive)
            ..._buildCategoryRails(state)
          else
            AudioSeriesGrid(
              state: state,
              onReset: _controller.resetFilters,
              onOpenSeries: _openSeries,
            ),
        ],
      ],
    );
  }

  List<Widget> _buildCategoryRails(AudioLibraryViewState state) {
    final categorized = state.seriesByCategory;
    final rails = <Widget>[];

    // Priority ordering for category rails
    final railOrder = [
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

    for (final cat in railOrder) {
      final list = categorized[cat];
      if (list != null && list.isNotEmpty) {
        rails.add(
          Padding(
            padding: const EdgeInsets.only(bottom: 24),
            child: AudioCategoryRail(
              title: cat,
              seriesList: list,
              onSeeAll: () => _controller.selectCategory(cat),
              onTapSeries: _openSeries,
            ),
          ),
        );
      }
    }

    // Add any remaining categories not in priority list
    for (final entry in categorized.entries) {
      if (!railOrder.contains(entry.key) && entry.value.isNotEmpty) {
        rails.add(
          Padding(
            padding: const EdgeInsets.only(bottom: 24),
            child: AudioCategoryRail(
              title: entry.key,
              seriesList: entry.value,
              onSeeAll: () => _controller.selectCategory(entry.key),
              onTapSeries: _openSeries,
            ),
          ),
        );
      }
    }

    if (rails.isEmpty && state.filteredSeries.isNotEmpty) {
      rails.add(
        AudioSeriesGrid(
          state: state,
          onReset: _controller.resetFilters,
          onOpenSeries: _openSeries,
        ),
      );
    }

    return rails;
  }

  Widget _buildYouTubeContent(AudioLibraryViewState state) {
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
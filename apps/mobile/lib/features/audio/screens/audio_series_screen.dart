import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../controllers/audio_series_controller.dart';
import '../models/audio_notice_target.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_series_header.dart';
import '../widgets/audio_track_list_tile.dart';
import '../widgets/playback_queue_sheet.dart';

/// Displays the tracks of an audio series with "Play All", individual track
/// resume badges, live equalizers, responsive layout constraints, and an
/// in-channel real-time search. Thin assembler: all behavior lives in
/// [AudioSeriesController], the sub-views are presentational widgets.
class AudioSeriesScreen extends StatefulWidget {
  final String seriesId;
  final AudioSeries? initialSeries;
  final AudioNoticeTarget? noticeTarget;

  const AudioSeriesScreen({
    super.key,
    required this.seriesId,
    this.initialSeries,
    this.noticeTarget,
  });

  @override
  State<AudioSeriesScreen> createState() => _AudioSeriesScreenState();
}

class _AudioSeriesScreenState extends State<AudioSeriesScreen> {
  late final AudioSeriesController _controller;
  Future<AudioTrack?>? _noticeTrack;
  final TextEditingController _searchController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _noticeTrack = widget.noticeTarget?.loadTrack();
    _controller = AudioSeriesController(
      seriesId: widget.seriesId,
      initialSeries: widget.initialSeries,
    );
    _scrollController.addListener(_onScroll);
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.extentAfter < 400) {
      _controller.loadMore();
    }
  }

  @override
  void dispose() {
    _scrollController
      ..removeListener(_onScroll)
      ..dispose();
    _controller.dispose();
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);

    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        final state = _controller.state;
        final series = state.series;

        return Scaffold(
          backgroundColor: tokens.background,
          bottomNavigationBar: _noticeTrack == null
              ? null
              : SafeArea(
                  child: FutureBuilder<AudioTrack?>(
                    future: _noticeTrack,
                    builder: (context, snapshot) {
                      final track = snapshot.data;
                      if (track != null) {
                        return MaxWidthBox(
                          child: AudioTrackListTile(
                            track: track,
                            index: 0,
                            savedPositionSeconds:
                                state.savedPositions[track.id] ?? 0,
                            queue: [track],
                            onPlay: () => _controller.playTrack(track),
                          ),
                        );
                      }
                      if (snapshot.connectionState != ConnectionState.done) {
                        return const LinearProgressIndicator();
                      }
                      return const Padding(
                        padding: EdgeInsets.all(12),
                        child: Text(
                          'The notified audio is unavailable. You can still browse the series.',
                        ),
                      );
                    },
                  ),
                ),
          appBar: AppBar(
            automaticallyImplyLeading: false,
            backgroundColor: tokens.background,
            elevation: 0,
            title: Text(
              series?.title ?? 'Series',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.bold,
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
                        size: 21,
                      ),
                    ),
                    tooltip: 'Playback Queue',
                    onPressed: () => showPlaybackQueueSheet(ctx, playerState),
                  );
                },
              ),
              if (series != null)
                PopupMenuButton<AudioTrackSort>(
                  initialValue: state.sort,
                  tooltip: 'Sort tracks',
                  icon: Icon(Icons.sort, color: tokens.onSurfaceMuted, size: 21),
                  onSelected: _controller.setSort,
                  itemBuilder: (_) => const [
                    PopupMenuItem(
                      value: AudioTrackSort.newest,
                      child: Text('Newest first'),
                    ),
                    PopupMenuItem(
                      value: AudioTrackSort.oldest,
                      child: Text('Oldest first'),
                    ),
                    PopupMenuItem(
                      value: AudioTrackSort.az,
                      child: Text('A–Z'),
                    ),
                  ],
                ),
              if (series != null)
                IconButton(
                  tooltip: 'Share',
                  icon: Icon(Icons.share_outlined, color: tokens.onSurfaceMuted, size: 21),
                  onPressed: () {
                    final link = DeepLinkService.audioSeries(widget.seriesId);
                    Share.share(
                      '${series.title} — ${series.speaker}\n$link',
                      subject: series.title,
                    );
                  },
                ),
            ],
          ),
          body: state.isLoading && series == null
              ? const Center(child: CircularProgressIndicator())
              : !state.isLoading && series == null
                  ? RefreshIndicator(
                      onRefresh: _controller.refresh,
                      child: LayoutBuilder(
                        builder: (context, constraints) =>
                            SingleChildScrollView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          child: ConstrainedBox(
                            constraints: BoxConstraints(
                              minHeight: constraints.maxHeight,
                            ),
                            child: Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.music_off_rounded,
                                      size: 48,
                                      color: tokens.onSurfaceMuted,
                                    ),
                                    const SizedBox(height: 12),
                                    Text(
                                      'Audio series not found',
                                      style:
                                          theme.textTheme.titleMedium?.copyWith(
                                        color: tokens.onSurface,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const SizedBox(height: 12),
                                    OutlinedButton.icon(
                                      onPressed: _controller.refresh,
                                      icon: const Icon(Icons.refresh),
                                      label: const Text('Retry'),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    )
                  : MaxWidthBox(
                      child: RefreshIndicator(
                        onRefresh: _controller.refresh,
                        child: CustomScrollView(
                          controller: _scrollController,
                          physics: const AlwaysScrollableScrollPhysics(),
                          slivers: [
                      SliverToBoxAdapter(
                        child: AudioSeriesHeader(
                          series: series,
                          resolveAllTracks: _controller.resolveAllTracks,
                          onPlayAll: _controller.playAll,
                        ),
                      ),

                      if (series != null)
                        SliverToBoxAdapter(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                            child: AudioSearchBar(
                              controller: _searchController,
                              hintText: state.totalTracks > 0
                                  ? 'Search ${state.totalTracks} tracks...'
                                  : 'Search this series...',
                              onChanged: _controller.setSearchQuery,
                              onClear: _controller.clearSearch,
                            ),
                          ),
                        ),

                      if (series != null && state.isSearching)
                        SliverToBoxAdapter(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 20),
                            child: Text(
                              state.filteredTracks.isEmpty && !state.isLoading
                                  ? 'No tracks match "${_searchController.text}".'
                                  : '${state.filteredTracks.length} matching tracks',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                          ),
                        ),

                      if (series != null &&
                          state.isLoading &&
                          state.filteredTracks.isEmpty)
                        const SliverToBoxAdapter(
                          child: Padding(
                            padding: EdgeInsets.symmetric(vertical: 32),
                            child: Center(child: CircularProgressIndicator()),
                          ),
                        ),

                      if (series != null)
                        SliverList(
                          delegate: SliverChildBuilderDelegate(
                            (context, index) {
                              final track = state.filteredTracks[index];
                              return AudioTrackListTile(
                                track: track,
                                index: index,
                                savedPositionSeconds:
                                    state.savedPositions[track.id] ?? 0,
                                queue: state.filteredTracks,
                                onPlay: () => _controller.playTrack(track),
                              );
                            },
                            childCount: state.filteredTracks.length,
                          ),
                        ),
                      if (state.isLoadingMore)
                        const SliverToBoxAdapter(
                          child: Padding(
                            padding: EdgeInsets.symmetric(vertical: 20),
                            child: Center(child: CircularProgressIndicator()),
                          ),
                        ),
                      const SliverToBoxAdapter(
                        child: SizedBox(height: 100),
                      ),
                    ],
                  ),
                ),
              ),
        );
      },
    );
  }
}
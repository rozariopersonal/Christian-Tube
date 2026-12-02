import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/language_meta.dart';
import '../controllers/audio_player_controller.dart';
import '../controllers/audio_series_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_artwork.dart';
import '../widgets/audio_download_all_button.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_track_list_tile.dart';
import '../widgets/audio_track_menu.dart';

/// YouTube Music–inspired Series Detail screen (`/audio/series/:id`).
///
/// Centered square artwork over a subtle token gradient, bold title + canonical
/// channel metadata (zero speaker byline), centered circular action bar,
/// inline track search ONLY when `> 12` tracks, and clean track rows with
/// animated equalizer & played ✓ checkmark.
class AudioSeriesScreen extends StatefulWidget {
  final String seriesId;
  final AudioSeries? initialSeries;
  final AudioSeriesController? controller;

  const AudioSeriesScreen({
    super.key,
    required this.seriesId,
    this.initialSeries,
    this.controller,
  });

  @override
  State<AudioSeriesScreen> createState() => _AudioSeriesScreenState();
}

class _AudioSeriesScreenState extends State<AudioSeriesScreen> {
  late final AudioSeriesController _controller;
  late final bool _ownsController;
  final TextEditingController _searchController = TextEditingController();
  bool _descriptionExpanded = false;

  @override
  void initState() {
    super.initState();
    if (widget.controller != null) {
      _controller = widget.controller!;
      _ownsController = false;
    } else {
      _controller = AudioSeriesController(
        seriesId: widget.seriesId,
        initialSeries: widget.initialSeries,
      );
      _ownsController = true;
    }
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    _searchController.dispose();
    super.dispose();
  }

  void _shareSeries(AudioSeries series) {
    final link = DeepLinkService.audioSeries(series.id);
    Share.share('${series.title}\n$link', subject: series.title);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        final state = _controller.state;
        final series = state.series;

        return Scaffold(
          backgroundColor: tokens.background,
          body: state.isLoading && series == null
              ? const Center(child: CircularProgressIndicator())
              : series == null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          'Series not found.',
                          style: theme.textTheme.bodyLarge?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                    )
                  : DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          stops: const [0.0, 0.35],
                          colors: [
                            context.accent.withValues(alpha: 0.14),
                            tokens.background,
                          ],
                        ),
                      ),
                      child: SafeArea(
                        bottom: false,
                        child: MaxWidthBox(
                          child: CustomScrollView(
                            slivers: [
                              SliverToBoxAdapter(
                                child: _buildAlbumHero(context, series, state),
                              ),
                              if (state.showInlineSearch)
                                SliverToBoxAdapter(
                                  child: Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                      16,
                                      4,
                                      16,
                                      10,
                                    ),
                                    child: AudioSearchBar(
                                      controller: _searchController,
                                      hintText: 'Filter tracks in this series...',
                                      onChanged: _controller.setSearchQuery,
                                      onClear: _controller.clearSearch,
                                    ),
                                  ),
                                ),
                              if (state.isSearching)
                                SliverToBoxAdapter(
                                  child: Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                      16,
                                      0,
                                      16,
                                      8,
                                    ),
                                    child: Text(
                                      state.filteredTracks.isEmpty
                                          ? 'No tracks match "${state.searchQuery}".'
                                          : '${state.filteredTracks.length} of ${series.tracks.length} tracks',
                                      style: theme.textTheme.bodySmall?.copyWith(
                                        color: tokens.onSurfaceMuted,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ),
                              if (series.tracks.isEmpty && state.isLoading)
                                const SliverToBoxAdapter(
                                  child: Padding(
                                    padding: EdgeInsets.all(32),
                                    child: Center(
                                      child: CircularProgressIndicator(),
                                    ),
                                  ),
                                )
                              else
                                SliverList(
                                  delegate: SliverChildBuilderDelegate(
                                    (context, index) {
                                      final visibleTracks = state.filteredTracks;
                                      final track = visibleTracks[index];
                                      return AudioTrackListTile(
                                        track: track,
                                        index: index,
                                        savedPositionSeconds:
                                            state.savedPositions[track.id] ?? 0,
                                        queue: visibleTracks,
                                        isPlayed: state.isTrackPlayed(track),
                                        onTogglePlayed: () =>
                                            _controller.toggleTrackPlayed(track),
                                      );
                                    },
                                    childCount: state.filteredTracks.length,
                                  ),
                                ),
                              const SliverToBoxAdapter(
                                child: SizedBox(height: 112),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
        );
      },
    );
  }

  Widget _buildAlbumHero(
    BuildContext context,
    AudioSeries series,
    AudioSeriesViewState state,
  ) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final langLabels = series.effectiveLanguages
        .map((c) => LanguageMeta.fromCode(c).englishName)
        .where((l) => l.isNotEmpty)
        .toSet()
        .join(', ');
    final trackCount =
        series.tracks.isNotEmpty ? series.tracks.length : series.trackCount;
    final metaParts = <String>[
      if (series.channelName != null && series.channelName!.trim().isNotEmpty)
        series.channelName!.trim(),
      if (langLabels.isNotEmpty) langLabels,
      '$trackCount ${trackCount == 1 ? 'track' : 'tracks'}',
      if (state.totalDuration.inMinutes > 0) _formatDuration(state.totalDuration),
    ];

    final playTarget = state.resumeTrack;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          AudioArtwork(
            imageUrl: series.coverUrl ?? series.channelThumbnail,
            size: 196,
            borderRadius: 16,
          ),
          const SizedBox(height: 18),
          Text(
            series.title,
            textAlign: TextAlign.center,
            style: theme.textTheme.headlineSmall?.copyWith(
              color: tokens.onSurface,
              fontWeight: FontWeight.w800,
            ),
          ),
          if (metaParts.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              metaParts.join(' · '),
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
                fontSize: 13.5,
              ),
            ),
          ],
          if (series.description.trim().isNotEmpty) ...[
            const SizedBox(height: 10),
            InkWell(
              onTap: () =>
                  setState(() => _descriptionExpanded = !_descriptionExpanded),
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                child: Text(
                  series.description.trim(),
                  textAlign: TextAlign.center,
                  maxLines: _descriptionExpanded ? null : 2,
                  overflow: _descriptionExpanded
                      ? TextOverflow.visible
                      : TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontSize: 13.5,
                  ),
                ),
              ),
            ),
          ],
          const SizedBox(height: 18),

          // Centered YT Music circular action bar
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 14,
            runSpacing: 10,
            children: [
              if (!kIsWeb)
                AudioDownloadAllButton(
                  tracks: series.tracks,
                  series: series,
                  circular: true,
                ),
              _CircularHeroAction(
                icon: Icons.playlist_add_rounded,
                tooltip: 'Add to playlist',
                onPressed: series.tracks.isEmpty
                    ? null
                    : () => showAddToPlaylistSheet(
                          context,
                          track: series.tracks.first,
                        ),
              ),
              // Primary circular Play / Resume button
              Tooltip(
                message: state.hasResumeProgress ? 'Resume' : 'Play all',
                child: SizedBox(
                  width: 60,
                  height: 60,
                  child: FilledButton(
                    onPressed: playTarget == null
                        ? null
                        : () {
                            final savedPos =
                                state.savedPositions[playTarget.id] ?? 0;
                            AudioPlayerController.instance.playTrack(
                              playTarget,
                              queue: series.tracks,
                              resumePositionSec:
                                  (state.hasResumeProgress && savedPos > 5)
                                      ? savedPos
                                      : null,
                            );
                          },
                    style: FilledButton.styleFrom(
                      shape: const CircleBorder(),
                      padding: EdgeInsets.zero,
                    ),
                    child: const Icon(Icons.play_arrow_rounded, size: 34),
                  ),
                ),
              ),
              _CircularHeroAction(
                icon: state.isSeriesSaved
                    ? Icons.bookmark_rounded
                    : Icons.bookmark_border_rounded,
                tooltip: state.isSeriesSaved ? 'Saved' : 'Save series',
                active: state.isSeriesSaved,
                onPressed: _controller.toggleSaveSeries,
              ),
              _CircularHeroAction(
                icon: Icons.share_outlined,
                tooltip: 'Share',
                onPressed: () => _shareSeries(series),
              ),
            ],
          ),
        ],
      ),
    );
  }

  static String _formatDuration(Duration d) {
    final hours = d.inHours;
    final mins = d.inMinutes.remainder(60);
    if (hours > 0) {
      return '${hours}h ${mins}m';
    }
    return '${mins}m';
  }
}

class _CircularHeroAction extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final bool active;
  final VoidCallback? onPressed;

  const _CircularHeroAction({
    required this.icon,
    required this.tooltip,
    this.active = false,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onPressed,
        customBorder: const CircleBorder(),
        child: Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: active
                ? colorScheme.primary.withValues(alpha: 0.14)
                : tokens.surfaceVariant,
            shape: BoxShape.circle,
          ),
          child: Icon(
            icon,
            size: 22,
            color: active ? colorScheme.primary : tokens.onSurface,
          ),
        ),
      ),
    );
  }
}

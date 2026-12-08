import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/hub_dashboard_card.dart';
import '../../auth/auth_service.dart';
import '../adapters/seed_audio_catalog.dart';
import '../controllers/audio_library_controller.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_series.dart';
import '../widgets/audio_continue_listening_card.dart';
import '../widgets/audio_search_delegate.dart';
import '../widgets/audio_series_list_tile.dart';
import '../widgets/playback_queue_sheet.dart';

/// Audio Hub screen — surfaces `Continue Listening` and 3 whole-card
/// `HubDashboardCard`s (`YouTube Audio`, `Archive`, `Songs`) that push
/// dedicated filterable section pages.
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
  late final AudioLibraryController _controller;
  late final bool _ownsController;

  @override
  void initState() {
    super.initState();
    if (widget.controller != null) {
      _controller = widget.controller!;
      _ownsController = false;
    } else if (widget.langController != null) {
      _controller = AudioLibraryController(
        langController: widget.langController,
      );
      _ownsController = true;
    } else {
      _controller = AudioLibraryController.shared;
      _ownsController = false;
    }
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _openSearch(AudioLibraryViewState state) async {
    final selected = await showSearch<AudioSeries?>(
      context: context,
      delegate: AudioSearchDelegate(state.eligibleSearchSeries),
    );
    if (selected == null || !mounted) return;
    await context.push('/audio/series/${selected.id}', extra: selected);
    if (mounted) {
      _controller.refreshLocalStatus();
    }
  }

  Future<void> _openSection(String routePath) async {
    await context.push(routePath, extra: _controller);
    if (mounted) {
      _controller.refreshLocalStatus();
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
        final isInitialLoading = state.isLoading && state.seriesList.isEmpty;
        final isAdmin = AuthService().isAdmin;

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            titleSpacing: 16,
            backgroundColor: tokens.background,
            elevation: 0,
            title: Text(
              'Audio',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
                color: tokens.onSurface,
              ),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.add_rounded),
                color: tokens.onSurfaceMuted,
                tooltip: isAdmin ? 'Add' : 'New',
                onPressed: () async {
                  await context.push(isAdmin ? '/curated-videos' : '/submit-video');
                  if (mounted) {
                    _controller.loadData(forceRefresh: true);
                  }
                },
              ),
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
                tooltip: 'Refresh Audio',
                onPressed: () => _controller.loadData(forceRefresh: true),
              ),
            ],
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
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.only(top: 12),
                    child: MaxWidthBox(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (!state.isLoading &&
                              identical(
                                  state.seriesList, SeedAudioCatalog.catalog))
                            Padding(
                              padding:
                                  const EdgeInsets.fromLTRB(16, 0, 16, 12),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 8,
                                ),
                                decoration: BoxDecoration(
                                  color: tokens.surfaceVariant,
                                  borderRadius: BorderRadius.circular(12),
                                  border:
                                      Border.all(color: tokens.surfaceBorder),
                                ),
                                child: Row(
                                  children: [
                                    Icon(
                                      Icons.cloud_off_rounded,
                                      size: 18,
                                      color: tokens.onSurfaceMuted,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        'Offline — showing sample catalog',
                                        style:
                                            theme.textTheme.bodySmall?.copyWith(
                                          color: tokens.onSurfaceMuted,
                                        ),
                                      ),
                                    ),
                                    TextButton(
                                      onPressed: () => _controller.loadData(
                                          forceRefresh: true),
                                      child: const Text('Retry'),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          if (state.lastPlayedTrack != null) ...[
                            AudioContinueListeningCard(
                              track: state.lastPlayedTrack!,
                              savedSeconds: state.lastPlayedSeconds,
                            ),
                            const SizedBox(height: 16),
                          ],
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: HubCardGrid(
                              cards: _buildCardWidgets(
                                state,
                                isInitialLoading: isInitialLoading,
                              ),
                            ),
                          ),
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

  List<Widget> _buildCardWidgets(
    AudioLibraryViewState state, {
    required bool isInitialLoading,
  }) {
    final ytSeries = state.seriesForSection(AudioFormat.youtube);
    final ytTracks = ytSeries.fold<int>(0, (sum, s) => sum + s.trackCount);
    final ytDownloaded = ytSeries
        .where((s) => state.downloadedSeriesIds.contains(s.id))
        .length;
    final hasSubs = state.hasChannelSubscriptions;

    final String ytKpi;
    final String ytHighlight;
    final String? ytBadge;
    if (isInitialLoading) {
      ytKpi = '— · Subscribed channels';
      ytHighlight = 'Loading audio channels…';
      ytBadge = null;
    } else if (!hasSubs && ytSeries.isEmpty) {
      ytKpi = '0 Channels · Tap to explore';
      ytHighlight = 'Follow YouTube channels to listen in audio mode';
      ytBadge = 'Explore';
    } else {
      final chWord = ytSeries.length == 1 ? 'Channel' : 'Channels';
      ytKpi =
          '${ytSeries.length} $chWord · ${AudioSeriesListTile.formatTrackCount(ytTracks)}';
      ytHighlight = ytSeries.isNotEmpty
          ? ytSeries.first.title
          : 'No matching channels in active filter';
      ytBadge = ytDownloaded > 0 ? '$ytDownloaded Offline' : 'Following';
    }

    final archSeries = state.seriesForSection(AudioFormat.archive);
    final archTracks = archSeries.fold<int>(0, (sum, s) => sum + s.trackCount);
    final archDownloaded = archSeries
        .where((s) => state.downloadedSeriesIds.contains(s.id))
        .length;

    final songSeries = state.seriesForSection(AudioFormat.songs);
    final songTracks = songSeries.fold<int>(0, (sum, s) => sum + s.trackCount);
    final songDownloaded = songSeries
        .where((s) => state.downloadedSeriesIds.contains(s.id))
        .length;

    return [
      HubDashboardCard(
        icon: Icons.subscriptions_outlined,
        title: 'YouTube Audio',
        kpiSubtitle: ytKpi,
        highlightText: ytHighlight,
        statusBadge: ytBadge,
        tags: [
          if (!isInitialLoading && hasSubs && ytSeries.isNotEmpty) 'Audio Feed',
        ],
        onTap: () => _openSection('/audio/youtube'),
      ),
      HubDashboardCard(
        icon: Icons.library_music_outlined,
        title: 'Archive',
        kpiSubtitle: isInitialLoading
            ? '— · Sermon archive'
            : '${archSeries.length} Series · ${AudioSeriesListTile.formatTrackCount(archTracks)}',
        highlightText: isInitialLoading
            ? 'Loading sermon archive…'
            : (archSeries.isNotEmpty
                ? archSeries.first.title
                : 'Bible Survey, Foundations & Studies'),
        statusBadge: archDownloaded > 0 ? '$archDownloaded Offline' : null,
        tags: const ['9 Categories'],
        onTap: () => _openSection('/audio/archive'),
      ),
      HubDashboardCard(
        icon: Icons.music_note_rounded,
        title: 'Songs',
        kpiSubtitle: isInitialLoading
            ? '— · Audio tracks & albums'
            : '${songSeries.length} ${songSeries.length == 1 ? 'Album' : 'Albums'} · ${AudioSeriesListTile.formatTrackCount(songTracks)}',
        highlightText: isInitialLoading
            ? 'Loading audio albums…'
            : (songSeries.isNotEmpty
                ? songSeries.first.title
                : 'Audio recordings & albums'),
        statusBadge: songDownloaded > 0 ? '$songDownloaded Offline' : null,
        tags: const ['Audio Tracks'],
        onTap: () => _openSection('/audio/songs'),
      ),
    ];
  }
}

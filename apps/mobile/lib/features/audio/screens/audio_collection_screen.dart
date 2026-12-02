import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/channel.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_avatar.dart';
import '../../channels/channel_service.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_download_service.dart';
import '../services/audio_local_store.dart';
import '../widgets/audio_artwork.dart';
import '../widgets/audio_track_list_tile.dart';

/// Supported modes for [AudioCollectionScreen] covering Smart Auto-Playlists,
/// Editorial Collections, Browse See-All, and Standalone Shared Tracks.
enum AudioCollectionKind {
  liked,
  watchLater,
  downloads,
  history,
  followed,
  editorialCollection,
  browse,
  standaloneTrack,
}

/// Reusable YT Music collection & smart-list screen backing:
/// `/audio/liked`, `/audio/watch-later`, `/audio/downloads`, `/audio/history`,
/// `/audio/followed`, `/audio/collections/:id`, `/audio/browse`, and
/// `/audio/tracks/:id?t=seconds`.
class AudioCollectionScreen extends StatefulWidget {
  final AudioCollectionKind kind;
  final String? resourceId;
  final String? scope;
  final String? sort;
  final int? startSeconds;
  final AudioCatalogService? catalogService;

  const AudioCollectionScreen({
    super.key,
    required this.kind,
    this.resourceId,
    this.scope,
    this.sort,
    this.startSeconds,
    this.catalogService,
  });

  @override
  State<AudioCollectionScreen> createState() => _AudioCollectionScreenState();
}

class _AudioCollectionScreenState extends State<AudioCollectionScreen> {
  late final AudioCatalogService _catalogService;
  bool _isLoading = true;
  String _title = '';
  String _subtitle = '';
  List<AudioTrack> _tracks = const [];
  List<AudioSeries> _series = const [];
  List<Channel> _channels = const [];
  AudioTrack? _standaloneTrack;

  @override
  void initState() {
    super.initState();
    _catalogService = widget.catalogService ?? AudioCatalogService();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    final store = AudioLocalStore.instance;

    try {
      switch (widget.kind) {
        case AudioCollectionKind.liked:
          _title = 'Liked Audio';
          _tracks = await store.getPinnedTracks(AudioPinReason.liked);
          _subtitle = '${_tracks.length} liked tracks';
          break;
        case AudioCollectionKind.watchLater:
          _title = 'Watch Later';
          _tracks = await store.getPinnedTracks(AudioPinReason.listenLater);
          _subtitle = '${_tracks.length} saved tracks';
          break;
        case AudioCollectionKind.downloads:
          _title = 'Downloads';
          if (kIsWeb) {
            _tracks = const [];
            _subtitle = 'Downloads are available on mobile';
          } else {
            _tracks = AudioDownloadService.instance.entries.values
                .where((e) => e.status == AudioDownloadStatus.completed)
                .map((e) => e.track)
                .toList(growable: false);
            _subtitle = '${_tracks.length} on this device';
          }
          break;
        case AudioCollectionKind.history:
          _title = 'Listening History';
          final entries = await store.getHistory();
          _tracks = entries
              .map((e) => e.trackSnapshot)
              .whereType<AudioTrack>()
              .toList(growable: false);
          _subtitle = '${_tracks.length} recently played';
          break;
        case AudioCollectionKind.followed:
          _title = 'Followed Channels';
          final service = ChannelService();
          final ids = service.subscribedChannelIds;
          _channels = service.channels
              .where((c) => ids.contains(c.id))
              .toList(growable: false);
          _subtitle = '${_channels.length} channels';
          break;
        case AudioCollectionKind.editorialCollection:
          _title = 'Collection';
          if (widget.resourceId != null) {
            final col = await _catalogService.getCollection(widget.resourceId!);
            if (col != null) {
              _title = col.title;
              _subtitle = col.subtitle ?? col.description;
              _series = col.series;
              _tracks = col.tracks;
            }
          }
          break;
        case AudioCollectionKind.browse:
          _title = widget.sort == 'newest' ? 'Recently Added' : 'Browse Audio';
          final page = await _catalogService.browse(
            filter: AudioFilterDraft(
              sortBy: widget.sort ?? 'featured',
            ),
            limit: 40,
          );
          _series = page.items;
          _tracks = page.tracks;
          _subtitle = '${_series.length} series';
          break;
        case AudioCollectionKind.standaloneTrack:
          _title = 'Audio Track';
          if (widget.resourceId != null) {
            _standaloneTrack =
                await _catalogService.getTrack(widget.resourceId!);
            if (_standaloneTrack != null) {
              _title = _standaloneTrack!.title;
              _subtitle = _standaloneTrack!.seriesTitle;
            }
          }
          break;
      }
    } catch (_) {}

    if (mounted) {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: tokens.background,
        elevation: 0,
        title: Text(
          _title,
          style: theme.textTheme.titleLarge?.copyWith(
            color: tokens.onSurface,
            fontWeight: FontWeight.w800,
          ),
        ),
        actions: [
          if (widget.kind == AudioCollectionKind.history && _tracks.isNotEmpty)
            TextButton(
              onPressed: () async {
                final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
                await UserPreferenceService.instance
                    .setAudioHistoryClearBefore(nowMs);
                await AudioLocalStore.instance.clearHistoryBefore(nowMs);
                await _load();
              },
              child: const Text('Clear'),
            ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : MaxWidthBox(
              child: widget.kind == AudioCollectionKind.standaloneTrack
                  ? _buildStandaloneTrack(context)
                  : widget.kind == AudioCollectionKind.followed
                      ? _buildFollowedChannels(context)
                      : _buildTracksAndSeries(context),
            ),
    );
  }

  Widget _buildStandaloneTrack(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final track = _standaloneTrack;

    if (track == null) {
      return Center(
        child: Text(
          'Track not found.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: tokens.onSurfaceMuted,
          ),
        ),
      );
    }

    final startSec = widget.startSeconds;
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 100),
      children: [
        Center(
          child: AudioArtwork(
            imageUrl: track.displayImageUrl,
            size: 200,
            borderRadius: 16,
          ),
        ),
        const SizedBox(height: 18),
        Text(
          track.title,
          textAlign: TextAlign.center,
          style: theme.textTheme.headlineSmall?.copyWith(
            color: tokens.onSurface,
            fontWeight: FontWeight.w800,
          ),
        ),
        if (track.seriesTitle.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            track.seriesTitle,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
        ],
        const SizedBox(height: 20),
        Center(
          child: FilledButton.icon(
            // Explicitly requires user tap to play (never autoplays deep links).
            onPressed: () => AudioPlayerController.instance.playTrack(
              track,
              queue: [track],
              resumePositionSec:
                  (startSec != null && startSec > 0) ? startSec : null,
            ),
            icon: const Icon(Icons.play_arrow_rounded),
            label: Text(
              startSec != null && startSec > 0
                  ? 'Play from ${startSec ~/ 60}:${(startSec % 60).toString().padLeft(2, '0')}'
                  : 'Play Track',
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildFollowedChannels(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    if (_channels.isEmpty) {
      return Center(
        child: Text(
          'No followed channels yet.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: tokens.onSurfaceMuted,
          ),
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.only(bottom: 100),
      itemCount: _channels.length,
      itemBuilder: (context, index) {
        final ch = _channels[index];
        return ListTile(
          minTileHeight: 64,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16),
          leading: ChannelAvatar(
            avatarUrl: ch.avatarUrl,
            channelTitle: ch.name,
            radius: 24,
          ),
          title: Text(
            ch.name,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurface,
              fontWeight: FontWeight.w600,
            ),
          ),
          trailing: Icon(
            Icons.chevron_right_rounded,
            color: tokens.onSurfaceMuted,
          ),
          onTap: () => GoRouter.maybeOf(context)?.push('/audio/channel/${ch.id}'),
        );
      },
    );
  }

  Widget _buildTracksAndSeries(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);

    if (_tracks.isEmpty && _series.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Text(
            _subtitle.isNotEmpty ? _subtitle : 'Nothing here yet.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
        ),
      );
    }

    return CustomScrollView(
      slivers: [
        if (_tracks.isNotEmpty) ...[
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _subtitle,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                        fontSize: 13.5,
                      ),
                    ),
                  ),
                  FilledButton.icon(
                    onPressed: () => AudioPlayerController.instance.playTrack(
                      _tracks.first,
                      queue: _tracks,
                    ),
                    icon: const Icon(Icons.play_arrow_rounded, size: 20),
                    label: const Text('Play all'),
                  ),
                ],
              ),
            ),
          ),
          SliverList(
            delegate: SliverChildBuilderDelegate(
              (context, index) => AudioTrackListTile(
                track: _tracks[index],
                index: index,
                queue: _tracks,
                showArtwork: true,
              ),
              childCount: _tracks.length,
            ),
          ),
        ],
        if (_series.isNotEmpty)
          SliverPadding(
            padding: const EdgeInsets.all(16),
            sliver: SliverGrid(
              gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent:
                    screenClass == ScreenClass.compact ? 220 : 240,
                mainAxisSpacing: 16,
                crossAxisSpacing: 14,
                childAspectRatio: 0.78,
              ),
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final s = _series[index];
                  return InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => GoRouter.maybeOf(context)
                        ?.push('/audio/series/${s.id}', extra: s),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: LayoutBuilder(
                            builder: (ctx, c) => AudioArtwork(
                              imageUrl: s.coverUrl ?? s.channelThumbnail,
                              size: c.maxWidth,
                              borderRadius: 12,
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          s.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w600,
                            fontSize: 14,
                          ),
                        ),
                        Text(
                          '${s.trackCount} tracks',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  );
                },
                childCount: _series.length,
              ),
            ),
          ),
        const SliverToBoxAdapter(child: SizedBox(height: 112)),
      ],
    );
  }
}

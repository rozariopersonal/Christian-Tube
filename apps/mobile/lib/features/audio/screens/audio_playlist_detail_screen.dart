import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/user_playlist_model.dart';
import '../services/audio_playlist_service.dart';
import '../widgets/audio_artwork.dart';
import '../widgets/audio_search_bar.dart';
import '../widgets/audio_track_list_tile.dart';

/// YT Music–inspired Unified Playlist Detail screen (`/audio/playlists/:id`).
///
/// Supports both Audio and Video items in a single synced playlist.
class AudioPlaylistDetailScreen extends StatefulWidget {
  final String playlistId;
  final UserPlaylistModel? initialPlaylist;
  final AudioPlaylistService? playlistService;

  const AudioPlaylistDetailScreen({
    super.key,
    required this.playlistId,
    this.initialPlaylist,
    this.playlistService,
  });

  @override
  State<AudioPlaylistDetailScreen> createState() =>
      _AudioPlaylistDetailScreenState();
}

class _AudioPlaylistDetailScreenState extends State<AudioPlaylistDetailScreen> {
  late final AudioPlaylistService _playlistService;
  final TextEditingController _searchController = TextEditingController();
  UserPlaylistModel? _playlist;
  bool _isLoading = true;
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _playlistService = widget.playlistService ?? AudioPlaylistService.instance;
    _playlist = widget.initialPlaylist;
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final fetched = await _playlistService.getPlaylist(widget.playlistId);
      if (mounted) {
        setState(() {
          _playlist = fetched ?? _playlist;
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  List<AudioTrack> _extractPlayableAudio(List<UserPlaylistItemModel> items) {
    final result = <AudioTrack>[];
    for (final item in items) {
      if (item.trackSnapshot != null) {
        result.add(item.trackSnapshot!);
      } else if (item.isAudio) {
        result.add(
          AudioTrack(
            id: item.mediaId,
            title: item.title,
            seriesId: '',
            seriesTitle: item.subtitle ?? '',
            durationSeconds: item.durationSeconds,
            audioUrl: '',
            thumbnailUrl: item.thumbnailUrl,
          ),
        );
      }
    }
    return result;
  }

  Future<void> _removeItem(UserPlaylistItemModel item) async {
    final ok = await _playlistService.removeItem(
      widget.playlistId,
      mediaId: item.mediaId,
      mediaType: item.mediaType,
    );
    if (ok && mounted && _playlist != null) {
      final nextItems = _playlist!.items
          .where((e) => e.id != item.id)
          .toList(growable: false);
      setState(() {
        _playlist = _playlist!.copyWith(
          items: nextItems,
          itemCount: nextItems.length,
        );
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final playlist = _playlist;

    if (_isLoading && playlist == null) {
      return Scaffold(
        backgroundColor: tokens.background,
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (playlist == null) {
      return Scaffold(
        backgroundColor: tokens.background,
        body: Center(
          child: Text(
            'Playlist not found.',
            style: theme.textTheme.bodyLarge?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
        ),
      );
    }

    final cleanQuery = _searchQuery.trim().toLowerCase();
    final visibleItems = cleanQuery.isEmpty
        ? playlist.items
        : playlist.items
            .where((i) =>
                i.title.toLowerCase().contains(cleanQuery) ||
                (i.subtitle ?? '').toLowerCase().contains(cleanQuery))
            .toList(growable: false);
    final playableAudio = _extractPlayableAudio(playlist.items);
    final showInlineSearch = playlist.items.length > 12;

    return Scaffold(
      backgroundColor: tokens.background,
      body: DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            stops: const [0.0, 0.32],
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
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
                    child: Column(
                      children: [
                        AudioArtwork(
                          imageUrl: playlist.coverUrl,
                          size: 184,
                          borderRadius: 16,
                          fallbackIcon: Icons.queue_music_rounded,
                        ),
                        const SizedBox(height: 16),
                        Text(
                          playlist.title,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.headlineSmall?.copyWith(
                            color: tokens.onSurface,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '${playlist.itemCount} ${playlist.itemCount == 1 ? 'item' : 'items'}',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                            fontSize: 13.5,
                          ),
                        ),
                        const SizedBox(height: 18),
                        Wrap(
                          alignment: WrapAlignment.center,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 14,
                          children: [
                            Tooltip(
                              message: 'Shuffle',
                              child: IconButton.filledTonal(
                                icon: const Icon(Icons.shuffle_rounded),
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                onPressed: playableAudio.isEmpty
                                    ? null
                                    : () {
                                        final shuffled =
                                            List<AudioTrack>.from(playableAudio)
                                              ..shuffle();
                                        AudioPlayerController.instance.playTrack(
                                          shuffled.first,
                                          queue: shuffled,
                                        );
                                      },
                              ),
                            ),
                            SizedBox(
                              width: 58,
                              height: 58,
                              child: FilledButton(
                                onPressed: playableAudio.isEmpty
                                    ? null
                                    : () => AudioPlayerController.instance
                                        .playTrack(
                                          playableAudio.first,
                                          queue: playableAudio,
                                        ),
                                style: FilledButton.styleFrom(
                                  shape: const CircleBorder(),
                                  padding: EdgeInsets.zero,
                                ),
                                child: const Icon(
                                  Icons.play_arrow_rounded,
                                  size: 32,
                                ),
                              ),
                            ),
                            Tooltip(
                              message: 'Share',
                              child: IconButton.filledTonal(
                                icon: const Icon(Icons.share_outlined),
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                onPressed: () => Share.share(
                                  playlist.title,
                                  subject: playlist.title,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                if (showInlineSearch)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
                      child: AudioSearchBar(
                        controller: _searchController,
                        hintText: 'Filter playlist items...',
                        onChanged: (q) => setState(() => _searchQuery = q),
                        onClear: () => setState(() => _searchQuery = ''),
                      ),
                    ),
                  ),
                if (visibleItems.isEmpty)
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(32),
                        child: Text(
                          'This playlist has no items yet.',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                    ),
                  )
                else
                  SliverList(
                    delegate: SliverChildBuilderDelegate(
                      (context, index) {
                        final item = visibleItems[index];
                        if (item.isAudio) {
                          final track = item.trackSnapshot ??
                              AudioTrack(
                                id: item.mediaId,
                                title: item.title,
                                seriesId: '',
                                seriesTitle: item.subtitle ?? '',
                                durationSeconds: item.durationSeconds,
                                audioUrl: '',
                                thumbnailUrl: item.thumbnailUrl,
                              );
                          return Dismissible(
                            key: ValueKey('pl_${item.id}'),
                            direction: DismissDirection.endToStart,
                            onDismissed: (_) => _removeItem(item),
                            background: Container(
                              color: theme.colorScheme.errorContainer,
                              alignment: Alignment.centerRight,
                              padding: const EdgeInsets.only(right: 20),
                              child: Icon(
                                Icons.delete_outline_rounded,
                                color: theme.colorScheme.onErrorContainer,
                              ),
                            ),
                            child: AudioTrackListTile(
                              track: track,
                              index: index,
                              queue: playableAudio,
                              showArtwork: true,
                            ),
                          );
                        }

                        // Video item in unified playlist
                        return ListTile(
                          minTileHeight: 64,
                          contentPadding:
                              const EdgeInsets.symmetric(horizontal: 16),
                          leading: AudioArtwork(
                            imageUrl: item.thumbnailUrl,
                            size: 48,
                            borderRadius: 8,
                            fallbackIcon: Icons.ondemand_video_rounded,
                          ),
                          title: Text(
                            item.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: tokens.onSurface,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                          subtitle: Text(
                            'Video${item.subtitle != null ? ' · ${item.subtitle}' : ''}',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                              fontSize: 13,
                            ),
                          ),
                          trailing: IconButton(
                            icon: Icon(
                              Icons.remove_circle_outline_rounded,
                              color: tokens.onSurfaceMuted,
                            ),
                            tooltip: 'Remove from playlist',
                            onPressed: () => _removeItem(item),
                          ),
                          onTap: () => GoRouter.maybeOf(context)
                              ?.push('/watch/${item.mediaId}'),
                        );
                      },
                      childCount: visibleItems.length,
                    ),
                  ),
                const SliverToBoxAdapter(child: SizedBox(height: 112)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

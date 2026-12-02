import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_avatar.dart';
import '../controllers/audio_library_controller.dart';
import '../models/user_playlist_model.dart';
import 'audio_artwork.dart';
import 'audio_track_menu.dart';

/// Unified Shared Library view (`?view=library`):
/// 1. 4 Smart Auto-Playlists: Liked, Watch Later, Downloads (hidden on Web), History
/// 2. Your Playlists (`+ New Playlist` + synced Audio/Video playlists)
/// 3. Followed Channels (shared `ChannelService`)
class AudioLibraryView extends StatelessWidget {
  final AudioLibraryViewState state;
  final VoidCallback onOpenLiked;
  final VoidCallback onOpenWatchLater;
  final VoidCallback onOpenDownloads;
  final VoidCallback onOpenHistory;
  final VoidCallback onClearHistory;
  final ValueChanged<UserPlaylistModel> onOpenPlaylist;
  final Future<UserPlaylistModel?> Function(String title, String? description)
      onCreatePlaylist;
  final Future<void> Function(String playlistId, String newTitle)
      onRenamePlaylist;
  final Future<void> Function(String playlistId) onDeletePlaylist;
  final ValueChanged<Channel> onOpenChannel;
  final VoidCallback onOpenAllFollowed;

  const AudioLibraryView({
    super.key,
    required this.state,
    required this.onOpenLiked,
    required this.onOpenWatchLater,
    required this.onOpenDownloads,
    required this.onOpenHistory,
    required this.onClearHistory,
    required this.onOpenPlaylist,
    required this.onCreatePlaylist,
    required this.onRenamePlaylist,
    required this.onDeletePlaylist,
    required this.onOpenChannel,
    required this.onOpenAllFollowed,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);

    final smartCards = <_SmartListCardData>[
      _SmartListCardData(
        title: 'Liked',
        subtitle: '${state.likedTracks.length} tracks',
        icon: Icons.favorite_rounded,
        onTap: onOpenLiked,
      ),
      _SmartListCardData(
        title: 'Watch Later',
        subtitle: '${state.watchLaterTracks.length} saved',
        icon: Icons.watch_later_rounded,
        onTap: onOpenWatchLater,
      ),
      if (!kIsWeb)
        _SmartListCardData(
          title: 'Downloads',
          subtitle: state.downloadedEntries.isEmpty
              ? 'On this device'
              : '${state.downloadedEntries.length} · ${_formatBytes(state.totalDownloadBytes)}',
          icon: Icons.download_done_rounded,
          onTap: onOpenDownloads,
        ),
      _SmartListCardData(
        title: 'History',
        subtitle: '${state.historyEntries.length} played',
        icon: Icons.history_rounded,
        onTap: onOpenHistory,
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // 1. Smart Auto-Playlists Grid
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: smartCards.length,
            gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent:
                  screenClass == ScreenClass.compact ? 240 : 280,
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
              mainAxisExtent: 82,
            ),
            itemBuilder: (context, index) =>
                _SmartListCard(data: smartCards[index]),
          ),
        ),

        if (state.historyEntries.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => _confirmClearHistory(context),
                icon: Icon(
                  Icons.delete_sweep_outlined,
                  size: 18,
                  color: tokens.onSurfaceMuted,
                ),
                label: Text(
                  'Clear history',
                  style: TextStyle(color: tokens.onSurfaceMuted, fontSize: 13),
                ),
              ),
            ),
          ),

        // 2. Your Playlists
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Your Playlists',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w800,
                    fontSize: 18,
                  ),
                ),
              ),
              FilledButton.tonalIcon(
                onPressed: () => showCreatePlaylistDialog(
                  context,
                  onCreate: onCreatePlaylist,
                ),
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('New Playlist'),
              ),
            ],
          ),
        ),
        if (state.userPlaylists.isEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: tokens.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: Text(
                'Create playlists to organize audio sermons, teachings, songs, and videos together.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                  fontSize: 13.5,
                ),
              ),
            ),
          )
        else
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: state.userPlaylists.length,
            itemBuilder: (context, index) {
              final playlist = state.userPlaylists[index];
              return ListTile(
                minTileHeight: 64,
                contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                leading: AudioArtwork(
                  imageUrl: playlist.coverUrl,
                  size: 50,
                  borderRadius: 8,
                  fallbackIcon: Icons.queue_music_rounded,
                ),
                title: Text(
                  playlist.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w600,
                    fontSize: 15,
                  ),
                ),
                subtitle: Text(
                  '${playlist.itemCount} ${playlist.itemCount == 1 ? 'item' : 'items'}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontSize: 13,
                  ),
                ),
                trailing: PopupMenuButton<String>(
                  icon: Icon(Icons.more_vert_rounded, color: tokens.onSurfaceMuted),
                  onSelected: (action) {
                    if (action == 'rename') {
                      _showRenameDialog(context, playlist);
                    } else if (action == 'delete') {
                      onDeletePlaylist(playlist.id);
                    }
                  },
                  itemBuilder: (_) => const [
                    PopupMenuItem(value: 'rename', child: Text('Rename')),
                    PopupMenuItem(value: 'delete', child: Text('Delete')),
                  ],
                ),
                onTap: () => onOpenPlaylist(playlist),
              );
            },
          ),

        // 3. Followed Channels
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 10),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Followed Channels',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.w800,
                    fontSize: 18,
                  ),
                ),
              ),
              if (state.followedChannels.isNotEmpty)
                TextButton(
                  onPressed: onOpenAllFollowed,
                  child: const Text('See all'),
                ),
            ],
          ),
        ),
        if (state.followedChannels.isEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Text(
              'Channels you follow will appear here with quick access to their audio.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
                fontSize: 13.5,
              ),
            ),
          )
        else
          SizedBox(
            height: 112,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: state.followedChannels.length,
              separatorBuilder: (_, __) => const SizedBox(width: 14),
              itemBuilder: (context, index) {
                final ch = state.followedChannels[index];
                return SizedBox(
                  width: 80,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => onOpenChannel(ch),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ChannelAvatar(
                          avatarUrl: ch.avatarUrl,
                          channelTitle: ch.name,
                          radius: 30,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          ch.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurface,
                            fontSize: 13,
                            height: 1.15,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
      ],
    );
  }

  Future<void> _confirmClearHistory(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear listening history?'),
        content: const Text(
          'This removes your listening history without deleting likes, playlists, or downloads.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Clear'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      onClearHistory();
    }
  }

  Future<void> _showRenameDialog(
    BuildContext context,
    UserPlaylistModel playlist,
  ) async {
    final controller = TextEditingController(text: playlist.title);
    try {
      final result = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Rename Playlist'),
          content: TextField(
            controller: controller,
            autofocus: true,
            maxLength: 120,
            decoration: const InputDecoration(labelText: 'Title'),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
              child: const Text('Save'),
            ),
          ],
        ),
      );
      if (result != null && result.isNotEmpty && result != playlist.title) {
        await onRenamePlaylist(playlist.id, result);
      }
    } finally {
      controller.dispose();
    }
  }

  static String _formatBytes(int bytes) {
    if (bytes <= 0) return '0 MB';
    final mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return '${(mb / 1024).toStringAsFixed(1)} GB';
    }
    return '${mb.toStringAsFixed(1)} MB';
  }
}

class _SmartListCardData {
  final String title;
  final String subtitle;
  final IconData icon;
  final VoidCallback onTap;

  const _SmartListCardData({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.onTap,
  });
}

class _SmartListCard extends StatelessWidget {
  final _SmartListCardData data;

  const _SmartListCard({required this.data});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Material(
      color: tokens.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: data.onTap,
        borderRadius: BorderRadius.circular(14),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  data.icon,
                  color: theme.colorScheme.primary,
                  size: 20,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      data.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      data.subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

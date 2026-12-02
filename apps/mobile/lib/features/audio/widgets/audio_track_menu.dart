import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/adaptive_sheet_frame.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/user_playlist_model.dart';
import '../services/audio_download_service.dart';
import '../services/audio_local_store.dart';
import '../services/audio_playlist_service.dart';

/// Overflow `⋮` button (48dp touch target) for any YT Music audio track row.
class AudioTrackOverflowButton extends StatelessWidget {
  final AudioTrack track;
  final bool? isLiked;
  final bool? isWatchLater;
  final bool? isPlayed;
  final VoidCallback? onToggleLike;
  final VoidCallback? onToggleWatchLater;
  final VoidCallback? onTogglePlayed;

  const AudioTrackOverflowButton({
    super.key,
    required this.track,
    this.isLiked,
    this.isWatchLater,
    this.isPlayed,
    this.onToggleLike,
    this.onToggleWatchLater,
    this.onTogglePlayed,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return IconButton(
      icon: Icon(Icons.more_vert_rounded, color: tokens.onSurfaceMuted),
      tooltip: 'More options',
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      onPressed: () => showAudioTrackMenu(
        context,
        track: track,
        isLiked: isLiked,
        isWatchLater: isWatchLater,
        isPlayed: isPlayed,
        onToggleLike: onToggleLike,
        onToggleWatchLater: onToggleWatchLater,
        onTogglePlayed: onTogglePlayed,
      ),
    );
  }
}

/// Adaptive YT Music track action menu:
/// Play Next, Add to Queue, Like, Watch Later, Add to Playlist,
/// Mark as Played/Unplayed, Download (mobile only), Watch Video (if linked), Share.
Future<void> showAudioTrackMenu(
  BuildContext context, {
  required AudioTrack track,
  bool? isLiked,
  bool? isWatchLater,
  bool? isPlayed,
  VoidCallback? onToggleLike,
  VoidCallback? onToggleWatchLater,
  VoidCallback? onTogglePlayed,
}) async {
  final store = AudioLocalStore.instance;
  final liked = isLiked ??
      (await store.getPinnedTracks(AudioPinReason.liked))
          .any((t) => t.id == track.id);
  final watchLater = isWatchLater ??
      (await store.getPinnedTracks(AudioPinReason.listenLater))
          .any((t) => t.id == track.id);
  final played = isPlayed ??
      AudioPlayerController.instance.state.isTrackPlayed(track.id) ||
          await store.isMarkedAsPlayed(track.id);
  final downloaded = !kIsWeb &&
      AudioDownloadService.instance.entryFor(track.id)?.status ==
          AudioDownloadStatus.completed;

  if (!context.mounted) return;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Theme.of(context).colorScheme.surface.withValues(alpha: 0),
    builder: (sheetCtx) {
      final tokens = sheetCtx.tokens;
      final textTheme = Theme.of(sheetCtx).textTheme;
      final subtitleParts = <String>[
        if (track.seriesTitle.isNotEmpty) track.seriesTitle,
        if (track.durationSeconds > 0) track.formattedDuration,
      ];

      void closeAndRun(VoidCallback fn) {
        Navigator.of(sheetCtx).pop();
        fn();
      }

      return AdaptiveSheetFrame(
        header: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                track.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (subtitleParts.isNotEmpty) ...[
                const SizedBox(height: 2),
                Text(
                  subtitleParts.join(' · '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontSize: 13,
                  ),
                ),
              ],
            ],
          ),
        ),
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.only(bottom: 16),
          children: [
            Divider(height: 1, color: tokens.surfaceBorder),
            _MenuRow(
              icon: Icons.queue_play_next_rounded,
              label: 'Play next',
              onTap: () => closeAndRun(
                () => AudioPlayerController.instance.playNext(track),
              ),
            ),
            _MenuRow(
              icon: Icons.playlist_add_rounded,
              label: 'Add to queue',
              onTap: () => closeAndRun(
                () => AudioPlayerController.instance.addToQueue(track),
              ),
            ),
            _MenuRow(
              icon: liked
                  ? Icons.favorite_rounded
                  : Icons.favorite_border_rounded,
              label: liked ? 'Remove from Liked' : 'Like',
              onTap: () => closeAndRun(() async {
                if (onToggleLike != null) {
                  onToggleLike();
                } else if (liked) {
                  await store.unpinTrack(track.id, AudioPinReason.liked);
                } else {
                  await store.pinTrack(track, AudioPinReason.liked);
                }
              }),
            ),
            _MenuRow(
              icon: watchLater
                  ? Icons.watch_later_rounded
                  : Icons.watch_later_outlined,
              label:
                  watchLater ? 'Remove from Watch Later' : 'Save to Watch Later',
              onTap: () => closeAndRun(() async {
                if (onToggleWatchLater != null) {
                  onToggleWatchLater();
                } else if (watchLater) {
                  await store.unpinTrack(track.id, AudioPinReason.listenLater);
                } else {
                  await store.pinTrack(track, AudioPinReason.listenLater);
                }
              }),
            ),
            _MenuRow(
              icon: Icons.library_add_rounded,
              label: 'Add to playlist',
              onTap: () {
                Navigator.of(sheetCtx).pop();
                showAddToPlaylistSheet(context, track: track);
              },
            ),
            _MenuRow(
              icon: played
                  ? Icons.radio_button_unchecked_rounded
                  : Icons.check_circle_outline_rounded,
              label: played ? 'Mark as unplayed' : 'Mark as played',
              onTap: () => closeAndRun(() {
                if (onTogglePlayed != null) {
                  onTogglePlayed();
                } else {
                  AudioPlayerController.instance
                      .setTrackPlayed(track.id, !played);
                }
              }),
            ),
            if (!kIsWeb)
              _MenuRow(
                icon: downloaded
                    ? Icons.delete_outline_rounded
                    : Icons.download_outlined,
                label: downloaded ? 'Remove download' : 'Download',
                onTap: () => closeAndRun(() {
                  if (downloaded) {
                    AudioDownloadService.instance.removeDownloaded(track.id);
                  } else {
                    AudioDownloadService.instance.downloadTracks([track]);
                  }
                }),
              ),
            if (track.youtubeVideoId != null &&
                track.youtubeVideoId!.isNotEmpty)
              _MenuRow(
                icon: Icons.ondemand_video_rounded,
                label: 'Watch video',
                onTap: () => closeAndRun(() {
                  context.push('/watch/${track.youtubeVideoId}');
                }),
              ),
            _MenuRow(
              icon: Icons.share_outlined,
              label: 'Share',
              onTap: () => closeAndRun(() {
                final link = DeepLinkService.audioSeries(track.seriesId);
                Share.share('${track.title}\n$link', subject: track.title);
              }),
            ),
          ],
        ),
      );
    },
  );
}

class _MenuRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _MenuRow({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    return ListTile(
      minTileHeight: 52,
      leading: Icon(icon, color: tokens.onSurface),
      title: Text(
        label,
        style: textTheme.bodyMedium?.copyWith(
          color: tokens.onSurface,
          fontSize: 15,
        ),
      ),
      onTap: onTap,
    );
  }
}

/// Adaptive dialog/sheet to create a new unified Audio + Video playlist.
Future<UserPlaylistModel?> showCreatePlaylistDialog(
  BuildContext context, {
  Future<UserPlaylistModel?> Function(String title, String? description)?
      onCreate,
}) async {
  final titleController = TextEditingController();
  final descController = TextEditingController();
  final screenClass = ScreenClass.of(context);

  Future<UserPlaylistModel?> submit(BuildContext dialogCtx) async {
    final title = titleController.text.trim();
    if (title.isEmpty) return null;
    final desc = descController.text.trim();
    final created = onCreate != null
        ? await onCreate(title, desc.isEmpty ? null : desc)
        : await AudioPlaylistService.instance.createPlaylist(
            title: title,
            description: desc.isEmpty ? null : desc,
          );
    if (dialogCtx.mounted) {
      Navigator.of(dialogCtx).pop(created);
    }
    return created;
  }

  Widget buildForm(BuildContext ctx) {
    final tokens = ctx.tokens;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: titleController,
          autofocus: true,
          maxLength: 120,
          decoration: const InputDecoration(
            labelText: 'Playlist title',
            hintText: 'e.g. Morning Devotions',
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: descController,
          maxLines: 2,
          decoration: const InputDecoration(
            labelText: 'Description (optional)',
          ),
        ),
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text('Cancel', style: TextStyle(color: tokens.onSurfaceMuted)),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: () => submit(ctx),
              child: const Text('Create'),
            ),
          ],
        ),
      ],
    );
  }

  try {
    if (screenClass != ScreenClass.compact) {
      return await showDialog<UserPlaylistModel>(
        context: context,
        builder: (dialogCtx) => AlertDialog(
          title: const Text('New Playlist'),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: SingleChildScrollView(child: buildForm(dialogCtx)),
          ),
        ),
      );
    }

    return await showModalBottomSheet<UserPlaylistModel>(
      context: context,
      isScrollControlled: true,
      backgroundColor:
          Theme.of(context).colorScheme.surface.withValues(alpha: 0),
      builder: (sheetCtx) => AdaptiveSheetFrame(
        header: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
          child: Text(
            'New Playlist',
            style: Theme.of(sheetCtx).textTheme.titleMedium?.copyWith(
                  color: sheetCtx.tokens.onSurface,
                  fontWeight: FontWeight.bold,
                ),
          ),
        ),
        contentPadding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: SingleChildScrollView(child: buildForm(sheetCtx)),
      ),
    );
  } finally {
    titleController.dispose();
    descController.dispose();
  }
}

/// Adaptive sheet listing user playlists to add [track] into, with `+ New Playlist`.
Future<void> showAddToPlaylistSheet(
  BuildContext context, {
  required AudioTrack track,
}) async {
  List<UserPlaylistModel> playlists = const [];
  try {
    playlists = await AudioPlaylistService.instance.listPlaylists();
  } catch (_) {}

  if (!context.mounted) return;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Theme.of(context).colorScheme.surface.withValues(alpha: 0),
    builder: (sheetCtx) {
      final tokens = sheetCtx.tokens;
      final theme = Theme.of(sheetCtx);
      return AdaptiveSheetFrame(
        header: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 16, 12),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Add to playlist',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: tokens.onSurface,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              TextButton.icon(
                onPressed: () async {
                  Navigator.of(sheetCtx).pop();
                  final created = await showCreatePlaylistDialog(context);
                  if (created != null) {
                    await AudioPlaylistService.instance.addItem(
                      created.id,
                      mediaType: 'audio',
                      mediaId: track.id,
                      snapshot: track.toJson(),
                    );
                  }
                },
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('New'),
              ),
            ],
          ),
        ),
        child: playlists.isEmpty
            ? Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
                child: Text(
                  'No playlists yet. Tap "New" to create one.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontSize: 14,
                  ),
                ),
              )
            : ListView.builder(
                shrinkWrap: true,
                padding: const EdgeInsets.only(bottom: 16),
                itemCount: playlists.length,
                itemBuilder: (ctx, index) {
                  final p = playlists[index];
                  return ListTile(
                    minTileHeight: 52,
                    leading: Icon(
                      Icons.queue_music_rounded,
                      color: theme.colorScheme.primary,
                    ),
                    title: Text(
                      p.title,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    subtitle: Text(
                      '${p.itemCount} items',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                        fontSize: 13,
                      ),
                    ),
                    onTap: () async {
                      Navigator.of(sheetCtx).pop();
                      await AudioPlaylistService.instance.addItem(
                        p.id,
                        mediaType: 'audio',
                        mediaId: track.id,
                        snapshot: track.toJson(),
                      );
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Added to "${p.title}"')),
                        );
                      }
                    },
                  );
                },
              ),
      );
    },
  );
}

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/models/video.dart';
import '../../../core/theme/app_tokens.dart';
import '../../playlists/services/playlist_service.dart';
import '../controllers/video_queue_controller.dart';

/// Full-width bottom sheet displaying the active "Play Now" video queue with
/// live reordering, item removal, clearing, and saving as a playlist.
Future<void> showVideoQueueSheet(
  BuildContext context, {
  VideoQueueController? controller,
  PlaylistService? playlistService,
  void Function(Video)? onSelectVideo,
}) {
  final queueController = controller ?? VideoQueueController.instance;
  final playlists = playlistService ?? PlaylistService.instance;
  final messenger = ScaffoldMessenger.maybeOf(context);
  final router = GoRouter.maybeOf(context);

  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: double.infinity),
    backgroundColor: Colors.transparent,
    builder: (ctx) {
      final tokens = ctx.tokens;
      final theme = Theme.of(ctx);

      return SizedBox(
        width: double.infinity,
        child: Material(
        color: tokens.surfaceElevated,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
        clipBehavior: Clip.antiAlias,
        child: SafeArea(
          top: false,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(ctx).height * 0.75,
            ),
            child: ListenableBuilder(
              listenable: queueController,
              builder: (listCtx, _) {
                final state = queueController.state;
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SizedBox(height: 12),
                    Center(
                      child: Container(
                        width: 36,
                        height: 4,
                        decoration: BoxDecoration(
                          color: tokens.surfaceBorder,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 10, 12, 8),
                      child: SizedBox(
                        width: double.infinity,
                        child: Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.queue_music_rounded,
                                  color: listCtx.primary,
                                  size: 22,
                                ),
                                const SizedBox(width: 8),
                                Flexible(
                                  child: Text(
                                    'Play Now (${state.count})',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: theme.textTheme.titleMedium?.copyWith(
                                      fontWeight: FontWeight.bold,
                                      color: tokens.onSurface,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            Wrap(
                              crossAxisAlignment: WrapCrossAlignment.center,
                              spacing: 4,
                              runSpacing: 4,
                              children: [
                                TextButton.icon(
                                  onPressed: state.hasQueue
                                      ? () => _openSavePlaylistDialog(
                                            listCtx,
                                            queueController: queueController,
                                            playlistService: playlists,
                                            messenger: messenger ??
                                                ScaffoldMessenger.maybeOf(
                                                  listCtx,
                                                ),
                                          )
                                      : null,
                                  style: TextButton.styleFrom(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 6,
                                    ),
                                    minimumSize: Size.zero,
                                    tapTargetSize:
                                        MaterialTapTargetSize.shrinkWrap,
                                  ),
                                  icon: const Icon(
                                    Icons.playlist_add_rounded,
                                    size: 18,
                                  ),
                                  label: const Text('Save as Playlist'),
                                ),
                                TextButton(
                                  onPressed: state.hasQueue
                                      ? queueController.clear
                                      : null,
                                  style: TextButton.styleFrom(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 6,
                                    ),
                                    minimumSize: Size.zero,
                                    tapTargetSize:
                                        MaterialTapTargetSize.shrinkWrap,
                                    foregroundColor: tokens.onSurfaceMuted,
                                  ),
                                  child: const Text('Clear'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    Divider(color: tokens.surfaceBorder, height: 1),
                    if (!state.hasQueue)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 24,
                          vertical: 36,
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.queue_play_next_rounded,
                              size: 36,
                              color: tokens.onSurfaceDisabled,
                            ),
                            const SizedBox(height: 10),
                            Text(
                              'Your Play Now queue is empty',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                          ],
                        ),
                      )
                    else
                      Flexible(
                        child: ReorderableListView.builder(
                          shrinkWrap: true,
                          buildDefaultDragHandles: false,
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          itemCount: state.queue.length,
                          onReorderItem: (oldIndex, newIndex) {
                            final adjusted =
                                newIndex > oldIndex ? newIndex + 1 : newIndex;
                            queueController.reorder(oldIndex, adjusted);
                          },
                          itemBuilder: (itemCtx, index) {
                            final video = state.queue[index];
                            final isCurrent = index == state.currentIndex;
                            return _QueueVideoTile(
                              key: ValueKey(video.id),
                              video: video,
                              index: index,
                              isCurrent: isCurrent,
                              onTap: () {
                                queueController.selectAt(index);
                                Navigator.of(ctx).pop();
                                if (onSelectVideo != null) {
                                  onSelectVideo(video);
                                } else {
                                  router?.push(
                                    '/watch/${video.id}',
                                    extra: video,
                                  );
                                }
                              },
                              onRemove: () => queueController.removeAt(index),
                            );
                          },
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
      );
    },
  );
}

Future<void> _openSavePlaylistDialog(
  BuildContext context, {
  required VideoQueueController queueController,
  required PlaylistService playlistService,
  required ScaffoldMessengerState? messenger,
}) async {
  final name = await showDialog<String>(
    context: context,
    builder: (_) => const _SaveQueuePlaylistDialog(),
  );
  if (name == null || name.isEmpty) return;

  final videos = List<Video>.of(queueController.state.queue);
  if (videos.isEmpty) return;

  final created = await playlistService.createPlaylistWithVideos(
    name,
    videos: videos,
  );
  messenger?.showSnackBar(
    SnackBar(
      content: Text(
        'Saved "${created.title}" (${created.videoCount} videos)',
      ),
      behavior: SnackBarBehavior.floating,
      duration: const Duration(seconds: 2),
    ),
  );
}

class _SaveQueuePlaylistDialog extends StatefulWidget {
  const _SaveQueuePlaylistDialog();

  @override
  State<_SaveQueuePlaylistDialog> createState() =>
      _SaveQueuePlaylistDialogState();
}

class _SaveQueuePlaylistDialogState extends State<_SaveQueuePlaylistDialog> {
  final TextEditingController _nameController = TextEditingController();

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  void _submit() {
    final trimmed = _nameController.text.trim();
    if (trimmed.isEmpty) return;
    Navigator.of(context).pop(trimmed);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Save Queue as Playlist'),
      content: SingleChildScrollView(
        child: TextField(
          controller: _nameController,
          autofocus: true,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _submit(),
          decoration: const InputDecoration(
            labelText: 'Playlist name',
            hintText: 'e.g. Sunday Watch Queue',
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('Save'),
        ),
      ],
    );
  }
}

class _QueueVideoTile extends StatelessWidget {
  final Video video;
  final int index;
  final bool isCurrent;
  final VoidCallback onTap;
  final VoidCallback onRemove;

  const _QueueVideoTile({
    super.key,
    required this.video,
    required this.index,
    required this.isCurrent,
    required this.onTap,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = context.primary;

    return Material(
      color: isCurrent ? primary.withValues(alpha: 0.10) : tokens.surfaceElevated,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          child: Row(
            children: [
              ReorderableDragStartListener(
                index: index,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 8,
                  ),
                  child: Icon(
                    Icons.drag_handle_rounded,
                    size: 20,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
              const SizedBox(width: 4),
              _QueueThumbnail(
                thumbnailUrl: video.thumbnailUrl,
                index: index,
                isCurrent: isCurrent,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      video.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight:
                            isCurrent ? FontWeight.w700 : FontWeight.w500,
                        color: isCurrent ? primary : tokens.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      video.channelTitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(
                  Icons.close_rounded,
                  size: 18,
                  color: tokens.onSurfaceMuted,
                ),
                tooltip: 'Remove from queue',
                visualDensity: VisualDensity.compact,
                onPressed: onRemove,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QueueThumbnail extends StatelessWidget {
  final String thumbnailUrl;
  final int index;
  final bool isCurrent;

  const _QueueThumbnail({
    required this.thumbnailUrl,
    required this.index,
    required this.isCurrent,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final primary = context.primary;

    Widget fallback() {
      return Container(
        width: 56,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: isCurrent
              ? primary.withValues(alpha: 0.16)
              : tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(6),
        ),
        child: isCurrent
            ? Icon(Icons.play_arrow_rounded, size: 18, color: primary)
            : Text(
                '${index + 1}',
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: tokens.onSurfaceMuted,
                    ),
              ),
      );
    }

    if (thumbnailUrl.isEmpty) {
      return fallback();
    }

    return SizedBox(
      width: 56,
      height: 32,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: Image.network(
              thumbnailUrl,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => fallback(),
            ),
          ),
          if (isCurrent)
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: Container(
                color: tokens.scrim.withValues(alpha: 0.45),
                alignment: Alignment.center,
                child: Icon(
                  Icons.play_arrow_rounded,
                  size: 18,
                  color: tokens.onScrim,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

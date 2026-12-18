import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../shared/ui/action_icon_button.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';

/// Full-width bottom sheet listing the current playback queue, listening live to
/// [controller] so queue mutations (play, reorder, remove, clear) update in-place.
Future<void> showPlaybackQueueSheet(
  BuildContext context,
  AudioPlayerState state, {
  AudioPlayerController? controller,
}) {
  final tokens = context.tokens;
  final activeController = controller ?? AudioPlayerController.instance;

  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: double.infinity),
    backgroundColor: tokens.surfaceElevated,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => SizedBox(
      width: double.infinity,
      child: _PlaybackQueueSheetBody(
        controller: activeController,
        initialState: state,
      ),
    ),
  );
}

class _PlaybackQueueSheetBody extends StatefulWidget {
  final AudioPlayerController controller;
  final AudioPlayerState initialState;

  const _PlaybackQueueSheetBody({
    required this.controller,
    required this.initialState,
  });

  @override
  State<_PlaybackQueueSheetBody> createState() =>
      _PlaybackQueueSheetBodyState();
}

class _PlaybackQueueSheetBodyState extends State<_PlaybackQueueSheetBody> {
  late bool _useInitialFallback;

  @override
  void initState() {
    super.initState();
    _useInitialFallback = widget.controller.state.queue.isEmpty &&
        widget.initialState.queue.isNotEmpty;
    widget.controller.addListener(_onControllerChanged);
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onControllerChanged);
    super.dispose();
  }

  void _onControllerChanged() {
    if (_useInitialFallback) {
      _useInitialFallback = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final primary = context.primary;

    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final liveState =
            _useInitialFallback ? widget.initialState : widget.controller.state;
        final queue = liveState.queue;
        final controller = widget.controller;

        return SafeArea(
          top: false,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(context).height * 0.7,
            ),
            child: Column(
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
                  child: Row(
                    children: [
                      Icon(Icons.queue_music, color: primary, size: 22),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Playback Queue (${queue.length} ${queue.length == 1 ? 'Track' : 'Tracks'})',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: tokens.onSurface,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: queue.isEmpty ? null : controller.clearQueue,
                        child: Text(
                          'Clear',
                          style: TextStyle(
                            color: queue.isEmpty
                                ? tokens.onSurfaceDisabled
                                : primary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                Divider(color: tokens.surfaceBorder, height: 1),
                if (queue.isEmpty)
                  Flexible(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 24,
                        vertical: 32,
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.queue_music_rounded,
                            size: 40,
                            color: tokens.onSurfaceMuted,
                          ),
                          const SizedBox(height: 12),
                          Text(
                            'Your Play Now queue is empty',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                              color: tokens.onSurface,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Use a track menu to add sermons to Play Next or Queue.',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                else
                  Flexible(
                    child: ReorderableListView.builder(
                      shrinkWrap: true,
                      buildDefaultDragHandles: false,
                      padding: const EdgeInsets.only(top: 8, bottom: 12),
                      itemCount: queue.length,
                      onReorderItem: (oldIndex, newIndex) =>
                          controller.reorderQueue(
                        oldIndex,
                        newIndex > oldIndex ? newIndex + 1 : newIndex,
                      ),
                      itemBuilder: (context, index) {
                        final item = queue[index];
                        final isCurrent = item.id == liveState.currentTrack?.id;
                        return _QueueTrackRow(
                          key: ValueKey(item.id),
                          index: index,
                          track: item,
                          isCurrent: isCurrent,
                          isPlaying: isCurrent && liveState.isPlaying,
                          onTap: () {
                            if (isCurrent) {
                              controller.togglePlayPause();
                            } else {
                              controller.playTrack(item, queue: queue);
                            }
                          },
                          onRemove: () => controller.removeFromQueue(index),
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _QueueTrackRow extends StatelessWidget {
  final int index;
  final AudioTrack track;
  final bool isCurrent;
  final bool isPlaying;
  final VoidCallback onTap;
  final VoidCallback onRemove;

  const _QueueTrackRow({
    super.key,
    required this.index,
    required this.track,
    required this.isCurrent,
    required this.isPlaying,
    required this.onTap,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final primary = context.primary;
    final theme = Theme.of(context);
    final creator =
        track.speaker.isNotEmpty ? track.speaker : track.seriesTitle;
    final hasDuration = track.durationSeconds > 0;
    final subtitleText = [
      if (creator.isNotEmpty) creator,
      if (hasDuration) track.formattedDuration,
    ].join(' · ');

    return Material(
      color:
          isCurrent ? primary.withValues(alpha: 0.08) : tokens.surfaceElevated,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              _QueueLeadingArt(
                index: index,
                imageUrl: track.displayImageUrl,
                isCurrent: isCurrent,
                isPlaying: isPlaying,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      track.title,
                      maxLines: 2,
                      softWrap: true,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight:
                            isCurrent ? FontWeight.bold : FontWeight.normal,
                        color: isCurrent ? primary : tokens.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitleText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              ActionIconButton(
                icon: Icon(
                  Icons.close_rounded,
                  size: 18,
                  color: theme.colorScheme.error,
                ),
                tooltip: 'Remove from queue',
                onPressed: onRemove,
              ),
              ReorderableDragStartListener(
                index: index,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 4,
                    vertical: 6,
                  ),
                  child: Icon(
                    Icons.drag_handle_rounded,
                    size: 20,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QueueLeadingArt extends StatelessWidget {
  final int index;
  final String? imageUrl;
  final bool isCurrent;
  final bool isPlaying;

  const _QueueLeadingArt({
    required this.index,
    required this.imageUrl,
    required this.isCurrent,
    required this.isPlaying,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final primary = context.primary;

    if (imageUrl == null) {
      return _QueueIndexBadge(index: index, isCurrent: isCurrent);
    }

    return SizedBox(
      width: 32,
      height: 32,
      child: Stack(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: CachedNetworkImage(
              imageUrl: imageUrl!,
              width: 32,
              height: 32,
              fit: BoxFit.cover,
              errorWidget: (_, __, ___) =>
                  _QueueIndexBadge(index: index, isCurrent: isCurrent),
            ),
          ),
          if (isCurrent)
            Positioned.fill(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: Container(
                  color: tokens.scrim.withValues(alpha: 0.45),
                  alignment: Alignment.center,
                  child: Icon(
                    isPlaying ? Icons.equalizer : Icons.pause,
                    size: 16,
                    color: primary,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _QueueIndexBadge extends StatelessWidget {
  final int index;
  final bool isCurrent;

  const _QueueIndexBadge({required this.index, required this.isCurrent});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final primary = context.primary;

    return Container(
      width: 28,
      height: 28,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color:
            isCurrent ? primary.withValues(alpha: 0.15) : tokens.surfaceVariant,
        shape: BoxShape.circle,
      ),
      child: isCurrent
          ? Icon(Icons.equalizer, size: 16, color: primary)
          : Text(
              '${index + 1}',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.bold,
                color: tokens.onSurfaceMuted,
              ),
            ),
    );
  }
}

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';

/// In-place `UP NEXT` queue panel inside [FullAudioPlayerSheet].
///
/// Features Repeat (`Off`/`All`/`One`) + Shuffle toggles, expandable
/// `Previously played` history, highlighted current track, and a
/// `ReorderableListView` for upcoming tracks with accessible Move Up/Down
/// and Remove controls.
class AudioQueuePanel extends StatefulWidget {
  final AudioPlayerState state;
  final AudioPlayerController controller;

  const AudioQueuePanel({
    super.key,
    required this.state,
    required this.controller,
  });

  @override
  State<AudioQueuePanel> createState() => _AudioQueuePanelState();
}

class _AudioQueuePanelState extends State<AudioQueuePanel> {
  bool _showPreviouslyPlayed = false;

  String _repeatLabel(AudioRepeatMode mode) {
    switch (mode) {
      case AudioRepeatMode.off:
        return 'Repeat off';
      case AudioRepeatMode.all:
        return 'Repeat all';
      case AudioRepeatMode.one:
        return 'Repeat one';
    }
  }

  IconData _repeatIcon(AudioRepeatMode mode) {
    switch (mode) {
      case AudioRepeatMode.off:
        return Icons.repeat_rounded;
      case AudioRepeatMode.all:
        return Icons.repeat_rounded;
      case AudioRepeatMode.one:
        return Icons.repeat_one_rounded;
    }
  }

  String _trackSubtitle(AudioTrack track) {
    final parts = <String>[
      if (track.seriesTitle.isNotEmpty) track.seriesTitle,
      if (track.durationSeconds > 0) track.formattedDuration,
    ];
    return parts.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;
    final state = widget.state;
    final queue = state.queue;
    final currentIndex = state.queueIndex;

    final previousCount =
        (currentIndex > 0 && currentIndex <= queue.length) ? currentIndex : 0;
    final hasCurrent = currentIndex >= 0 && currentIndex < queue.length;
    final upNextStart = hasCurrent ? currentIndex + 1 : 0;
    final upNextTracks = upNextStart < queue.length
        ? queue.sublist(upNextStart)
        : const <AudioTrack>[];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Repeat, Shuffle, Clear Up Next controls
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              _QueueToggleChip(
                icon: _repeatIcon(state.repeatMode),
                label: _repeatLabel(state.repeatMode),
                active: state.repeatMode != AudioRepeatMode.off,
                onTap: widget.controller.cycleRepeatMode,
              ),
              _QueueToggleChip(
                icon: Icons.shuffle_rounded,
                label: state.shuffleEnabled ? 'Shuffle on' : 'Shuffle',
                active: state.shuffleEnabled,
                onTap: widget.controller.toggleShuffle,
              ),
              if (upNextTracks.isNotEmpty)
                TextButton(
                  onPressed: widget.controller.clearUpNext,
                  style: TextButton.styleFrom(
                    minimumSize: const Size(0, 48),
                    foregroundColor: tokens.onSurfaceMuted,
                  ),
                  child: const Text('Clear up next'),
                ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Expanded(
          child: queue.isEmpty
              ? Center(
                  child: Text(
                    'Queue is empty',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontSize: 14,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                )
              : CustomScrollView(
                  slivers: [
                    // Expandable Previously Played
                    if (previousCount > 0)
                      SliverToBoxAdapter(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            InkWell(
                              onTap: () => setState(() {
                                _showPreviouslyPlayed = !_showPreviouslyPlayed;
                              }),
                              child: ConstrainedBox(
                                constraints:
                                    const BoxConstraints(minHeight: 48),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 10,
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          'Previously played ($previousCount)',
                                          style: theme.textTheme.labelLarge
                                              ?.copyWith(
                                            fontSize: 13,
                                            color: tokens.onSurfaceMuted,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                      Icon(
                                        _showPreviouslyPlayed
                                            ? Icons.expand_less_rounded
                                            : Icons.expand_more_rounded,
                                        color: tokens.onSurfaceMuted,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                            if (_showPreviouslyPlayed)
                              ...List.generate(previousCount, (idx) {
                                final item = queue[idx];
                                return _QueueTrackTile(
                                  track: item,
                                  subtitle: _trackSubtitle(item),
                                  isCurrent: false,
                                  isPlaying: false,
                                  onTap: () => widget.controller.playTrack(
                                    item,
                                    queue: queue,
                                  ),
                                );
                              }),
                            Divider(height: 1, color: tokens.surfaceBorder),
                          ],
                        ),
                      ),

                    // Current Track
                    if (hasCurrent)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                          child: Container(
                            decoration: BoxDecoration(
                              color: primary.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: primary.withValues(alpha: 0.3),
                              ),
                            ),
                            child: _QueueTrackTile(
                              track: queue[currentIndex],
                              subtitle: _trackSubtitle(queue[currentIndex]),
                              isCurrent: true,
                              isPlaying: state.isPlaying,
                              onTap: widget.controller.togglePlayPause,
                            ),
                          ),
                        ),
                      ),

                    // Up Next header
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
                        child: Text(
                          upNextTracks.isEmpty
                              ? 'Up next (0)'
                              : 'Up next (${upNextTracks.length})',
                          style: theme.textTheme.labelLarge?.copyWith(
                            fontSize: 13,
                            color: tokens.onSurfaceMuted,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),

                    if (upNextTracks.isEmpty)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 16,
                          ),
                          child: Text(
                            'No upcoming tracks in queue.',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontSize: 13.5,
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ),
                      )
                    else
                      SliverReorderableList(
                        itemCount: upNextTracks.length,
                        onReorderItem: (oldLocal, newLocal) {
                          widget.controller.reorderQueue(
                            upNextStart + oldLocal,
                            upNextStart + newLocal,
                          );
                        },
                        itemBuilder: (context, localIdx) {
                          final globalIdx = upNextStart + localIdx;
                          final item = upNextTracks[localIdx];
                          final entryKey =
                              globalIdx < state.queueEntryIds.length
                                  ? state.queueEntryIds[globalIdx]
                                  : '${item.id}_$globalIdx';
                          final canMoveUp = localIdx > 0;
                          final canMoveDown =
                              localIdx < upNextTracks.length - 1;

                          return Material(
                            key: ValueKey(entryKey),
                            color: tokens.background.withValues(alpha: 0),
                            child: _QueueTrackTile(
                              track: item,
                              subtitle: _trackSubtitle(item),
                              isCurrent: false,
                              isPlaying: false,
                              onTap: () => widget.controller.playTrack(
                                item,
                                queue: queue,
                              ),
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  PopupMenuButton<String>(
                                    tooltip: 'Track queue actions',
                                    color: tokens.surfaceElevated,
                                    constraints: const BoxConstraints(
                                      minWidth: 48,
                                      minHeight: 48,
                                    ),
                                    icon: Icon(
                                      Icons.more_vert_rounded,
                                      color: tokens.onSurfaceMuted,
                                      size: 20,
                                    ),
                                    onSelected: (action) {
                                      switch (action) {
                                        case 'move_up':
                                          if (canMoveUp) {
                                            widget.controller.reorderQueue(
                                              globalIdx,
                                              globalIdx - 1,
                                            );
                                          }
                                          break;
                                        case 'move_down':
                                          if (canMoveDown) {
                                            widget.controller.reorderQueue(
                                              globalIdx,
                                              globalIdx + 1,
                                            );
                                          }
                                          break;
                                        case 'remove':
                                          widget.controller
                                              .removeFromQueue(globalIdx);
                                          break;
                                      }
                                    },
                                    itemBuilder: (_) => [
                                      if (canMoveUp)
                                        PopupMenuItem(
                                          value: 'move_up',
                                          child: Text(
                                            'Move up',
                                            style: TextStyle(
                                              color: tokens.onSurface,
                                            ),
                                          ),
                                        ),
                                      if (canMoveDown)
                                        PopupMenuItem(
                                          value: 'move_down',
                                          child: Text(
                                            'Move down',
                                            style: TextStyle(
                                              color: tokens.onSurface,
                                            ),
                                          ),
                                        ),
                                      PopupMenuItem(
                                        value: 'remove',
                                        child: Text(
                                          'Remove from queue',
                                          style: TextStyle(
                                            color: tokens.onSurface,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  ReorderableDragStartListener(
                                    index: localIdx,
                                    child: SizedBox(
                                      width: 48,
                                      height: 48,
                                      child: Icon(
                                        Icons.drag_handle_rounded,
                                        color: tokens.onSurfaceMuted,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),

                    const SliverToBoxAdapter(child: SizedBox(height: 24)),
                  ],
                ),
        ),
      ],
    );
  }
}

class _QueueToggleChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _QueueToggleChip({
    required this.icon,
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Material(
      color: active ? primary.withValues(alpha: 0.16) : tokens.surfaceVariant,
      borderRadius: BorderRadius.circular(24),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  icon,
                  size: 18,
                  color: active ? primary : tokens.onSurfaceMuted,
                ),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontSize: 13,
                    fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                    color: active ? primary : tokens.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _QueueTrackTile extends StatelessWidget {
  final AudioTrack track;
  final String subtitle;
  final bool isCurrent;
  final bool isPlaying;
  final VoidCallback onTap;
  final Widget? trailing;

  const _QueueTrackTile({
    required this.track,
    required this.subtitle,
    required this.isCurrent,
    required this.isPlaying,
    required this.onTap,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: SizedBox(
                  width: 44,
                  height: 44,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      Container(
                        color: tokens.surfaceVariant,
                        child: track.displayImageUrl != null
                            ? CachedNetworkImage(
                                imageUrl: track.displayImageUrl!,
                                fit: BoxFit.cover,
                                errorWidget: (_, __, ___) => Icon(
                                  Icons.headphones_rounded,
                                  size: 20,
                                  color: primary,
                                ),
                              )
                            : Icon(
                                Icons.headphones_rounded,
                                size: 20,
                                color: primary,
                              ),
                      ),
                      if (isCurrent)
                        Container(
                          color: tokens.scrim.withValues(alpha: 0.45),
                          alignment: Alignment.center,
                          child: Icon(
                            isPlaying
                                ? Icons.equalizer_rounded
                                : Icons.pause_rounded,
                            size: 20,
                            color: tokens.onScrim,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      track.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontSize: 14,
                        fontWeight:
                            isCurrent ? FontWeight.w700 : FontWeight.w500,
                        color: isCurrent ? primary : tokens.onSurface,
                      ),
                    ),
                    if (subtitle.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontSize: 13,
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (trailing != null) trailing!,
            ],
          ),
        ),
      ),
    );
  }
}

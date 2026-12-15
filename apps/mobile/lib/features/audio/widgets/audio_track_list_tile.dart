import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import 'audio_track_action_icons.dart';

/// Always-expanded row in the series track list: full-width title, Indian date
/// and duration, anchored play/pause button, slim 2px resume bar, and unboxed
/// action icons (download, watch video, share).
class AudioTrackListTile extends StatelessWidget {
  final AudioTrack track;
  final int index;
  final int savedPositionSeconds;
  final List<AudioTrack> queue;
  final VoidCallback? onPlay;
  final AudioPlayerController? controller;

  const AudioTrackListTile({
    super.key,
    required this.track,
    required this.index,
    required this.savedPositionSeconds,
    required this.queue,
    this.onPlay,
    this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final activeController = controller ?? AudioPlayerController.instance;

    return ListenableBuilder(
      listenable: activeController,
      builder: (context, _) {
        final state = activeController.state;
        final isCurrentTrack = state.currentTrack?.id == track.id;
        final isLoading = isCurrentTrack && state.isLoading;
        final isPlaying = isCurrentTrack && state.isPlaying;
        final savedPos = savedPositionSeconds;

        void playFromHere() {
          if (isLoading) return;
          if (isCurrentTrack) {
            activeController.togglePlayPause();
          } else if (onPlay != null) {
            onPlay!();
          } else {
            activeController.playNow(track);
          }
        }

        final int activePos = isCurrentTrack && state.position.inSeconds > 0
            ? state.position.inSeconds
            : savedPos;
        final int totalSec = isCurrentTrack && state.duration.inSeconds > 0
            ? state.duration.inSeconds
            : track.durationSeconds;
        final double? progressRatio = (totalSec > 0 && activePos > 5)
            ? (activePos / totalSec).clamp(0.0, 1.0)
            : null;
        final int remainingSec =
            progressRatio != null ? (totalSec - activePos).clamp(0, totalSec) : 0;

        final dateText = formatIndianDate(track.publishedAt);
        final remainingText = formatRemainingTime(remainingSec);

        return Material(
          color: isCurrentTrack
              ? theme.colorScheme.primary.withValues(alpha: 0.05)
              : tokens.surface,
          child: InkWell(
            onTap: playFromHere,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Stack(
                  children: [
                    if (isCurrentTrack)
                      Positioned(
                        left: 0,
                        top: 12,
                        bottom: 12,
                        child: Container(
                          width: 3,
                          decoration: BoxDecoration(
                            color: theme.colorScheme.primary,
                            borderRadius: const BorderRadius.horizontal(
                              right: Radius.circular(999),
                            ),
                          ),
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          // Anchored primary row: Title + Date/Duration left, Play/Pause right
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        if (isCurrentTrack)
                                          Padding(
                                            padding: const EdgeInsets.only(top: 2, right: 6),
                                            child: Icon(
                                              isPlaying
                                                  ? Icons.equalizer_rounded
                                                  : Icons.graphic_eq_rounded,
                                              size: 16,
                                              color: theme.colorScheme.primary,
                                            ),
                                          ),
                                        Expanded(
                                          child: Text(
                                            track.title,
                                            maxLines: 2,
                                            softWrap: true,
                                            overflow: TextOverflow.ellipsis,
                                            style: theme.textTheme.bodyMedium?.copyWith(
                                              fontWeight: FontWeight.w600,
                                              color: isCurrentTrack
                                                  ? theme.colorScheme.primary
                                                  : tokens.onSurface,
                                              height: 1.32,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 5),
                                    Wrap(
                                      crossAxisAlignment:
                                          WrapCrossAlignment.center,
                                      spacing: 6,
                                      runSpacing: 4,
                                      children: [
                                        if (dateText.isNotEmpty)
                                          Text(
                                            dateText,
                                            style: theme.textTheme.bodySmall
                                                ?.copyWith(
                                              color: tokens.onSurfaceMuted,
                                            ),
                                          ),
                                        _TrackDurationBadge(
                                          durationSeconds: track.durationSeconds,
                                          formattedDuration:
                                              track.formattedDuration,
                                        ),
                                        if (remainingText.isNotEmpty)
                                          Text(
                                            '· $remainingText',
                                            style: theme.textTheme.bodySmall
                                                ?.copyWith(
                                              color: theme.colorScheme.primary,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              Material(
                                color: isCurrentTrack
                                    ? theme.colorScheme.primary
                                    : tokens.surfaceVariant,
                                shape: CircleBorder(
                                  side: isCurrentTrack
                                      ? BorderSide.none
                                      : BorderSide(color: tokens.surfaceBorder),
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: IconButton(
                                  icon: isLoading
                                      ? SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2.2,
                                            color: theme.colorScheme.onPrimary,
                                          ),
                                        )
                                      : Icon(
                                          isPlaying
                                              ? Icons.pause_rounded
                                              : Icons.play_arrow_rounded,
                                          size: 22,
                                          color: isCurrentTrack
                                              ? theme.colorScheme.onPrimary
                                              : tokens.onSurface,
                                        ),
                                  tooltip: isLoading
                                      ? 'Loading'
                                      : (isPlaying ? 'Pause' : 'Play'),
                                  onPressed: isLoading ? null : playFromHere,
                                  constraints: const BoxConstraints(
                                    minWidth: 40,
                                    minHeight: 40,
                                  ),
                                  padding: EdgeInsets.zero,
                                  visualDensity: VisualDensity.compact,
                                ),
                              ),
                            ],
                          ),

                          // Full-width 2px resume progress bar
                          if (progressRatio != null) ...[
                            const SizedBox(height: 10),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                value: progressRatio,
                                minHeight: 2,
                                backgroundColor: tokens.surfaceBorder,
                                valueColor: AlwaysStoppedAnimation<Color>(
                                  theme.colorScheme.primary,
                                ),
                              ),
                            ),
                          ],

                          const SizedBox(height: 8),

                          // Unboxed ghost action icons (Download, Video, Share, Queue)
                          AudioTrackActionIcons(
                            track: track,
                            positionSeconds: activePos,
                            controller: activeController,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                Divider(
                  height: 1,
                  thickness: 1,
                  indent: 16,
                  endIndent: 16,
                  color: tokens.surfaceBorder,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _TrackDurationBadge extends StatelessWidget {
  final int durationSeconds;
  final String formattedDuration;

  const _TrackDurationBadge({
    required this.durationSeconds,
    required this.formattedDuration,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final hasDuration = durationSeconds > 0;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (hasDuration) ...[
            Icon(
              Icons.schedule_rounded,
              size: 12,
              color: tokens.onSurfaceMuted,
            ),
            const SizedBox(width: 4),
          ],
          Text(
            hasDuration ? formattedDuration : 'Audio',
            style: theme.textTheme.labelSmall?.copyWith(
              color: hasDuration ? tokens.onSurface : tokens.onSurfaceMuted,
              fontWeight: FontWeight.w600,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

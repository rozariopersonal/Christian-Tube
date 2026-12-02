import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import 'audio_artwork.dart';
import 'audio_equalizer_bars.dart';
import 'audio_track_menu.dart';

/// Clean YT Music track row: artwork or track number, animated equalizer on the
/// active playing track, title, concise speaker-free metadata (duration +
/// scripture chip), played ✓ checkmark, and `⋮` overflow menu.
class AudioTrackListTile extends StatelessWidget {
  final AudioTrack track;
  final int index;
  final int savedPositionSeconds;
  final List<AudioTrack> queue;
  final bool showArtwork;
  final bool? isPlayed;
  final bool? isLiked;
  final bool? isWatchLater;
  final VoidCallback? onToggleLike;
  final VoidCallback? onToggleWatchLater;
  final VoidCallback? onTogglePlayed;
  final VoidCallback? onTapOverride;

  const AudioTrackListTile({
    super.key,
    required this.track,
    required this.index,
    this.savedPositionSeconds = 0,
    required this.queue,
    this.showArtwork = false,
    this.isPlayed,
    this.isLiked,
    this.isWatchLater,
    this.onToggleLike,
    this.onToggleWatchLater,
    this.onTogglePlayed,
    this.onTapOverride,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return ListenableBuilder(
      listenable: AudioPlayerController.instance,
      builder: (context, _) {
        final playerState = AudioPlayerController.instance.state;
        final isCurrent = playerState.currentTrack?.id == track.id;
        final isPlaying = isCurrent && playerState.isPlaying;
        final completed = isPlayed ??
            playerState.isTrackPlayed(track.id) ||
                (track.durationSeconds > 0 &&
                    savedPositionSeconds >= track.durationSeconds * 0.95);

        void handleTap() {
          if (onTapOverride != null) {
            onTapOverride!();
            return;
          }
          if (isCurrent) {
            AudioPlayerController.instance.togglePlayPause();
          } else {
            AudioPlayerController.instance.playTrack(
              track,
              queue: queue,
              resumePositionSec:
                  (!completed && savedPositionSeconds > 5)
                      ? savedPositionSeconds
                      : null,
            );
          }
        }

        final metaParts = <String>[
          if (showArtwork && track.seriesTitle.isNotEmpty) track.seriesTitle,
          if (track.durationSeconds > 0) track.formattedDuration,
          if (!isCurrent && !completed && savedPositionSeconds > 5)
            'Resumes ${_formatSec(savedPositionSeconds)}',
        ];

        return InkWell(
          onTap: handleTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 60),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            color: isCurrent
                ? theme.colorScheme.primary.withValues(alpha: 0.08)
                : null,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                if (showArtwork)
                  AudioArtwork(
                    imageUrl: track.displayImageUrl,
                    size: 48,
                    borderRadius: 8,
                    isPlayed: completed,
                    overlay: isCurrent
                        ? ColoredBox(
                            color: tokens.scrim.withValues(alpha: 0.55),
                            child: Center(
                              child: AudioEqualizerBars(
                                isPlaying: isPlaying,
                                color: tokens.onScrim,
                                size: 18,
                              ),
                            ),
                          )
                        : null,
                  )
                else
                  SizedBox(
                    width: 34,
                    child: Center(
                      child: isCurrent
                          ? AudioEqualizerBars(
                              isPlaying: isPlaying,
                              color: theme.colorScheme.primary,
                              size: 18,
                            )
                          : Text(
                              '${track.sequence ?? (index + 1)}',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                              ),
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
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontSize: 14.5,
                          fontWeight:
                              isCurrent ? FontWeight.w700 : FontWeight.w500,
                          color: isCurrent
                              ? theme.colorScheme.primary
                              : tokens.onSurface,
                        ),
                      ),
                      if (metaParts.isNotEmpty || track.hasScripture) ...[
                        const SizedBox(height: 3),
                        Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            if (metaParts.isNotEmpty)
                              Text(
                                metaParts.join(' · '),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  fontSize: 13,
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            if (track.hasScripture)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: theme.colorScheme.primary
                                      .withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  track.scriptureRefText,
                                  style: theme.textTheme.labelMedium?.copyWith(
                                    color: theme.colorScheme.primary,
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                if (completed && !showArtwork)
                  Padding(
                    padding: const EdgeInsets.only(left: 4),
                    child: Icon(
                      Icons.check_circle_rounded,
                      size: 18,
                      color: theme.colorScheme.primary,
                      semanticLabel: 'Played',
                    ),
                  ),
                AudioTrackOverflowButton(
                  track: track,
                  isLiked: isLiked,
                  isWatchLater: isWatchLater,
                  isPlayed: completed,
                  onToggleLike: onToggleLike,
                  onToggleWatchLater: onToggleWatchLater,
                  onTogglePlayed: onTogglePlayed,
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  static String _formatSec(int seconds) {
    final m = seconds ~/ 60;
    final s = (seconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }
}

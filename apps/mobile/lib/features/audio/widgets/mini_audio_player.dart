import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/playback_state.dart';
import 'audio_track_action_icons.dart';
import 'full_audio_player_sheet.dart';
import 'playback_queue_sheet.dart';

/// Standard height reserved for the floating mini audio player.
const double kMiniAudioPlayerHeight = 122.0;

/// Persistent floating mini-player docked right above the bottom navigation bar.
///
/// Mirrors the always-expanded track list design (no thumbnail, single-line
/// marquee title, Indian date + elapsed/duration, full-width progress bar,
/// unboxed action icons) with an additional close button.
class MiniAudioPlayer extends StatelessWidget {
  final AudioPlayerState state;

  const MiniAudioPlayer({
    super.key,
    required this.state,
  });

  @override
  Widget build(BuildContext context) {
    final track = state.currentTrack;
    if (track == null) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final accentBg = theme.colorScheme.primary;
    final onAccent = theme.colorScheme.onPrimary;
    final onAccentMuted = onAccent.withValues(alpha: 0.78);

    final dateText = formatIndianDate(track.publishedAt);
    final elapsedText = formatDurationClock(state.position.inSeconds);
    final totalSeconds = state.duration.inSeconds > 0
        ? state.duration.inSeconds
        : track.durationSeconds;
    final totalText =
        totalSeconds > 0 ? formatDurationClock(totalSeconds) : '';
    final timeText =
        totalText.isNotEmpty ? '$elapsedText / $totalText' : elapsedText;
    final metaText = dateText.isNotEmpty ? '$dateText · $timeText' : timeText;

    return SizedBox(
      height: kMiniAudioPlayerHeight,
      child: Align(
        alignment: Alignment.bottomCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: kContentMaxWidth),
          child: SafeArea(
            top: false,
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              child: Semantics(
                label: 'Now playing: ${track.title}',
                button: true,
                child: GestureDetector(
                  onVerticalDragEnd: (details) {
                    if (details.primaryVelocity != null &&
                        details.primaryVelocity! < -200) {
                      FullAudioPlayerSheet.show(context);
                    } else if (details.primaryVelocity != null &&
                        details.primaryVelocity! > 200) {
                      if (state.isPlaying) {
                        AudioPlayerController.instance.togglePlayPause();
                      }
                      AudioPlayerController.instance.dismissMiniPlayer();
                    }
                  },
                  onHorizontalDragEnd: (details) {
                    if (details.primaryVelocity != null) {
                      if (details.primaryVelocity! < -300) {
                        AudioPlayerController.instance.skipNext();
                      } else if (details.primaryVelocity! > 300) {
                        AudioPlayerController.instance.skipPrevious();
                      }
                    }
                  },
                  child: Material(
                    color: accentBg,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(color: onAccent.withValues(alpha: 0.18)),
                    ),
                    elevation: 4,
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => FullAudioPlayerSheet.show(context),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(12, 5, 10, 6),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Drag handle hint
                            Center(
                              child: Container(
                                width: 30,
                                height: 3,
                                decoration: BoxDecoration(
                                  color: onAccent.withValues(alpha: 0.42),
                                  borderRadius: BorderRadius.circular(2),
                                ),
                              ),
                            ),
                            const SizedBox(height: 5),

                            // Top Row: Equalizer + Marquee Title + Date/Time | Play/Pause + Close
                            Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            state.isPlaying
                                                ? Icons.equalizer_rounded
                                                : Icons.graphic_eq_rounded,
                                            size: 15,
                                            color: onAccent,
                                          ),
                                          const SizedBox(width: 6),
                                          Expanded(
                                            child: _MarqueeText(
                                              text: track.title,
                                              style: theme.textTheme.bodyMedium
                                                      ?.copyWith(
                                                    fontWeight: FontWeight.w600,
                                                    color: onAccent,
                                                  ) ??
                                                  TextStyle(
                                                    fontSize: 14,
                                                    fontWeight: FontWeight.w600,
                                                    color: onAccent,
                                                  ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 1),
                                      Text(
                                        metaText,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style:
                                            theme.textTheme.bodySmall?.copyWith(
                                          color: onAccentMuted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                IconButton(
                                  icon: Badge.count(
                                    count: state.queue.length,
                                    isLabelVisible: state.queue.isNotEmpty,
                                    child: Icon(
                                      Icons.queue_music_rounded,
                                      size: 20,
                                      color: onAccentMuted,
                                    ),
                                  ),
                                  tooltip: 'Playback Queue',
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.all(4),
                                  constraints: const BoxConstraints(
                                    minWidth: 30,
                                    minHeight: 30,
                                  ),
                                  onPressed: () =>
                                      showPlaybackQueueSheet(context, state),
                                ),
                                const SizedBox(width: 2),
                                if (state.isLoading)
                                  SizedBox(
                                    width: 34,
                                    height: 34,
                                    child: Center(
                                      child: SizedBox(
                                        width: 18,
                                        height: 18,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2.2,
                                          color: onAccent,
                                        ),
                                      ),
                                    ),
                                  )
                                else
                                  Material(
                                    color: onAccent,
                                    shape: const CircleBorder(),
                                    clipBehavior: Clip.antiAlias,
                                    child: IconButton(
                                      icon: Icon(
                                        state.isPlaying
                                            ? Icons.pause_rounded
                                            : Icons.play_arrow_rounded,
                                        size: 19,
                                        color: accentBg,
                                      ),
                                      tooltip:
                                          state.isPlaying ? 'Pause' : 'Play',
                                      visualDensity: VisualDensity.compact,
                                      padding: EdgeInsets.zero,
                                      constraints: const BoxConstraints(
                                        minWidth: 34,
                                        minHeight: 34,
                                      ),
                                      onPressed: () => AudioPlayerController
                                          .instance
                                          .togglePlayPause(),
                                    ),
                                  ),
                                const SizedBox(width: 2),
                                IconButton(
                                  icon: Icon(
                                    Icons.close_rounded,
                                    size: 18,
                                    color: onAccentMuted,
                                  ),
                                  tooltip: 'Close player',
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.all(4),
                                  constraints: const BoxConstraints(
                                    minWidth: 28,
                                    minHeight: 28,
                                  ),
                                  onPressed: () {
                                    if (state.isPlaying) {
                                      AudioPlayerController.instance
                                          .togglePlayPause();
                                    }
                                    AudioPlayerController.instance
                                        .dismissMiniPlayer();
                                  },
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),

                            // Full-width hairline progress bar
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                value: state.progress,
                                minHeight: 2.5,
                                backgroundColor:
                                    onAccent.withValues(alpha: 0.25),
                                valueColor:
                                    AlwaysStoppedAnimation<Color>(onAccent),
                              ),
                            ),
                            const SizedBox(height: 4),

                            // Bottom Row: Unboxed action icons + Series name
                            AudioTrackActionIcons(
                              track: track,
                              positionSeconds: state.position.inSeconds,
                              foregroundColor: onAccentMuted,
                              trailing: Flexible(
                                child: Text(
                                  track.seriesTitle,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.labelSmall?.copyWith(
                                    color: onAccentMuted,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Single-line scrolling marquee ticker that pauses briefly before scrolling
/// overflowing [text], keeping a single [Text] widget in the tree.
class _MarqueeText extends StatefulWidget {
  final String text;
  final TextStyle style;

  const _MarqueeText({
    required this.text,
    required this.style,
  });

  @override
  State<_MarqueeText> createState() => _MarqueeTextState();
}

class _MarqueeTextState extends State<_MarqueeText>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  Timer? _pauseTimer;
  bool _shouldScroll = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 6),
    )..addStatusListener((status) {
        if (status == AnimationStatus.completed) {
          _scheduleReverseOrReset();
        } else if (status == AnimationStatus.dismissed && _shouldScroll) {
          _scheduleForward();
        }
      });
  }

  @override
  void dispose() {
    _pauseTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _scheduleForward() {
    _pauseTimer?.cancel();
    _pauseTimer = Timer(const Duration(seconds: 2), () {
      if (mounted && _shouldScroll) {
        _controller.forward();
      }
    });
  }

  void _scheduleReverseOrReset() {
    _pauseTimer?.cancel();
    _pauseTimer = Timer(const Duration(seconds: 1), () {
      if (mounted && _shouldScroll) {
        _controller.reverse();
      }
    });
  }

  void _syncAnimation(bool shouldScroll) {
    if (_shouldScroll == shouldScroll) return;
    _shouldScroll = shouldScroll;
    if (shouldScroll) {
      _scheduleForward();
    } else {
      _pauseTimer?.cancel();
      _controller.stop();
      _controller.value = 0;
    }
  }

  @override
  Widget build(BuildContext context) {
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        final painter = TextPainter(
          text: TextSpan(text: widget.text, style: widget.style),
          maxLines: 1,
          textDirection: Directionality.of(context),
        )..layout();

        final overflowAmount = painter.width - constraints.maxWidth;
        final overflows = overflowAmount > 1.0;
        _syncAnimation(overflows && !disableAnimations);

        if (!overflows) {
          return Text(
            widget.text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: widget.style,
          );
        }

        return ClipRect(
          child: SizedBox(
            height: painter.height,
            child: AnimatedBuilder(
              animation: _controller,
              builder: (context, child) {
                final dx = -_controller.value * overflowAmount;
                return Transform.translate(
                  offset: Offset(dx, 0),
                  child: child,
                );
              },
              child: OverflowBox(
                alignment: Alignment.centerLeft,
                maxWidth: double.infinity,
                child: Text(widget.text, maxLines: 1, style: widget.style),
              ),
            ),
          ),
        );
      },
    );
  }
}

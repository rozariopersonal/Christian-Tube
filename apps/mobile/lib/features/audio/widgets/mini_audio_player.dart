import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../models/playback_state.dart';
import 'full_audio_player_sheet.dart';

/// Standard height reserved for the slim persistent mini audio player.
const double kMiniAudioPlayerHeight = 68.0;

/// Global slim persistent mini-player docked above the bottom navigation bar
/// (or at the bottom of the content pane on medium/expanded layouts).
///
/// YouTube Music–inspired gestures:
/// - Tap anywhere (or swipe up) -> opens [FullAudioPlayerSheet].
/// - Swipe left / right -> skips Next / Previous track in queue.
/// - Swipe down or tap `×` -> calls [AudioPlayerController.stopAndDismiss].
class MiniAudioPlayer extends StatelessWidget {
  final AudioPlayerState state;
  final AudioPlayerController? controller;
  final VoidCallback? onExpand;

  const MiniAudioPlayer({
    super.key,
    required this.state,
    this.controller,
    this.onExpand,
  });

  String _subtitleFor(AudioTrack track) {
    final series = track.seriesTitle.trim();
    final channel = track.channelName?.trim() ?? '';
    if (series.isNotEmpty && channel.isNotEmpty && series != channel) {
      return '$series · $channel';
    }
    if (series.isNotEmpty) return series;
    if (channel.isNotEmpty) return channel;
    return '';
  }

  void _handleExpand(BuildContext context) {
    if (onExpand != null) {
      onExpand!();
      return;
    }
    FullAudioPlayerSheet.show(context, controller: controller);
  }

  @override
  Widget build(BuildContext context) {
    final track = state.currentTrack;
    if (track == null) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;
    final ctrl = controller ?? AudioPlayerController.instance;
    final subtitle = _subtitleFor(track);

    return SizedBox(
      height: kMiniAudioPlayerHeight,
      width: double.infinity,
      child: Semantics(
        label: subtitle.isNotEmpty
            ? 'Now playing: ${track.title}, $subtitle'
            : 'Now playing: ${track.title}',
        button: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onHorizontalDragEnd: (details) {
            final velocity = details.primaryVelocity;
            if (velocity == null) return;
            if (velocity < -250) {
              HapticFeedback.lightImpact();
              ctrl.skipNext();
            } else if (velocity > 250) {
              HapticFeedback.lightImpact();
              ctrl.skipPrevious();
            }
          },
          onVerticalDragEnd: (details) {
            final velocity = details.primaryVelocity;
            if (velocity == null) return;
            if (velocity > 200) {
              HapticFeedback.lightImpact();
              ctrl.stopAndDismiss();
            } else if (velocity < -200) {
              _handleExpand(context);
            }
          },
          child: Material(
            color: tokens.surfaceElevated,
            child: Column(
              mainAxisSize: MainAxisSize.max,
              children: [
                // 2px top progress bar
                LinearProgressIndicator(
                  value: state.progress,
                  minHeight: 2.0,
                  backgroundColor: tokens.surfaceVariant,
                  valueColor: AlwaysStoppedAnimation<Color>(primary),
                ),
                Expanded(
                  child: InkWell(
                    onTap: () => _handleExpand(context),
                    child: Align(
                      alignment: Alignment.center,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(
                          maxWidth: kContentMaxWidth,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.only(left: 12, right: 4),
                          child: Row(
                            children: [
                              // Rounded artwork
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: Container(
                                  width: 44,
                                  height: 44,
                                  color: tokens.surfaceVariant,
                                  child: track.displayImageUrl != null
                                      ? CachedNetworkImage(
                                          imageUrl: track.displayImageUrl!,
                                          fit: BoxFit.cover,
                                          errorWidget: (_, __, ___) => Icon(
                                            Icons.headphones_rounded,
                                            color: primary,
                                            size: 22,
                                          ),
                                        )
                                      : Icon(
                                          Icons.headphones_rounded,
                                          color: primary,
                                          size: 22,
                                        ),
                                ),
                              ),
                              const SizedBox(width: 12),

                              // Title + series/channel subtitle
                              Expanded(
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      track.title,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style:
                                          theme.textTheme.bodyMedium?.copyWith(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w600,
                                        color: tokens.onSurface,
                                      ),
                                    ),
                                    if (subtitle.isNotEmpty) ...[
                                      const SizedBox(height: 2),
                                      Text(
                                        subtitle,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style:
                                            theme.textTheme.bodyMedium?.copyWith(
                                          fontSize: 13,
                                          color: tokens.onSurfaceMuted,
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              ),

                              // Play/Pause button (>= 48dp touch target)
                              if (state.isLoading)
                                SizedBox(
                                  width: 48,
                                  height: 48,
                                  child: Center(
                                    child: SizedBox(
                                      width: 22,
                                      height: 22,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.5,
                                        color: primary,
                                      ),
                                    ),
                                  ),
                                )
                              else
                                IconButton(
                                  icon: Icon(
                                    state.isPlaying
                                        ? Icons.pause_rounded
                                        : Icons.play_arrow_rounded,
                                    size: 28,
                                    color: primary,
                                  ),
                                  tooltip: state.isPlaying ? 'Pause' : 'Play',
                                  constraints: const BoxConstraints(
                                    minWidth: 48,
                                    minHeight: 48,
                                  ),
                                  onPressed: () => ctrl.togglePlayPause(),
                                ),

                              // Dismiss button (>= 48dp touch target)
                              IconButton(
                                icon: Icon(
                                  Icons.close_rounded,
                                  size: 20,
                                  color: tokens.onSurfaceMuted,
                                ),
                                tooltip: 'Dismiss player',
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                onPressed: () => ctrl.stopAndDismiss(),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                Divider(height: 1, thickness: 1, color: tokens.surfaceBorder),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

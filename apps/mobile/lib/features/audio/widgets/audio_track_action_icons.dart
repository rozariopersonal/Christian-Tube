import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import 'audio_track_download_control.dart';

/// Formats an ISO-8601 date string into Indian readable format (`12 Jan 2025`).
/// Returns an empty string when [isoDate] is null, empty, or unparseable.
String formatIndianDate(String? isoDate) {
  if (isoDate == null || isoDate.trim().isEmpty) return '';
  final parsed = DateTime.tryParse(isoDate.trim());
  if (parsed == null) return '';
  const months = <String>[
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final day = parsed.day.toString().padLeft(2, '0');
  final month = months[parsed.month - 1];
  return '$day $month ${parsed.year}';
}

/// Formats remaining playback seconds into a compact hint (e.g. `28m left`).
String formatRemainingTime(int remainingSeconds) {
  if (remainingSeconds <= 0) return '';
  final hours = remainingSeconds ~/ 3600;
  final minutes = (remainingSeconds % 3600) ~/ 60;
  if (hours > 0) {
    return '${hours}h ${minutes}m left';
  }
  if (minutes > 0) {
    return '${minutes}m left';
  }
  return '${remainingSeconds}s left';
}

/// Formats elapsed seconds as `m:ss` or `h:mm:ss` for mini-player readouts.
String formatDurationClock(int totalSeconds) {
  final clamped = totalSeconds < 0 ? 0 : totalSeconds;
  final hours = clamped ~/ 3600;
  final minutes = (clamped % 3600) ~/ 60;
  final seconds = clamped % 60;
  if (hours > 0) {
    return '$hours:${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
  }
  return '$minutes:${seconds.toString().padLeft(2, '0')}';
}

/// Opens the linked YouTube video for [track] at [positionSeconds] when > 5s.
void openTrackVideo(BuildContext context, AudioTrack track, int positionSeconds) {
  final videoId = track.youtubeVideoId;
  if (videoId == null || videoId.isEmpty) return;
  final startQuery = positionSeconds > 5 ? '?start=$positionSeconds' : '';
  context.push('/watch/$videoId$startQuery');
}

/// Shares [track] with a deep link to its audio series.
void shareAudioTrack(AudioTrack track) {
  final link = DeepLinkService.audioSeries(track.seriesId);
  Share.share(
    'Listening to "${track.title}"\nOpen in ChristianApp: $link',
    subject: '${track.title} — ${track.seriesTitle}',
  );
}

/// Shared unboxed ghost action icons row (Download, Watch Video, Share,
/// Play Next, Add to Queue) used by both the track list item and mini player.
class AudioTrackActionIcons extends StatelessWidget {
  final AudioTrack track;
  final int positionSeconds;
  final Widget? trailing;
  final AudioPlayerController? controller;
  final bool showQueueMenu;
  final Color? foregroundColor;

  const AudioTrackActionIcons({
    super.key,
    required this.track,
    required this.positionSeconds,
    this.trailing,
    this.controller,
    this.showQueueMenu = true,
    this.foregroundColor,
  });

  void _showFeedback(BuildContext context, String message) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          duration: const Duration(seconds: 2),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final iconColor = foregroundColor ?? tokens.onSurfaceMuted;
    final dividerColor =
        foregroundColor?.withValues(alpha: 0.25) ?? tokens.surfaceBorder;
    final hasVideo =
        track.youtubeVideoId != null && track.youtubeVideoId!.isNotEmpty;
    final activeController = controller ?? AudioPlayerController.instance;

    return Row(
      children: [
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                AudioTrackDownloadControl(
                  track: track,
                  compact: true,
                  foregroundColor: foregroundColor,
                ),
                if (hasVideo) ...[
                  const SizedBox(width: 4),
                  _GhostIconButton(
                    icon: Icons.videocam_outlined,
                    tooltip: 'Watch video',
                    color: iconColor,
                    onPressed: () =>
                        openTrackVideo(context, track, positionSeconds),
                  ),
                ],
                const SizedBox(width: 4),
                _GhostIconButton(
                  icon: Icons.share_outlined,
                  tooltip: 'Share',
                  color: iconColor,
                  onPressed: () => shareAudioTrack(track),
                ),
                if (showQueueMenu) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Container(
                      width: 1,
                      height: 16,
                      color: dividerColor,
                    ),
                  ),
                  _GhostIconButton(
                    icon: Icons.bolt_rounded,
                    tooltip: 'Play Now',
                    color: iconColor,
                    onPressed: () => activeController.playNow(track),
                  ),
                  const SizedBox(width: 4),
                  _GhostIconButton(
                    icon: Icons.playlist_play_rounded,
                    tooltip: 'Play Next',
                    color: iconColor,
                    onPressed: () {
                      activeController.playNext(track);
                      _showFeedback(context, 'Added to Play Next');
                    },
                  ),
                  const SizedBox(width: 4),
                  _GhostIconButton(
                    icon: Icons.add_to_queue_rounded,
                    tooltip: 'Add to Queue',
                    color: iconColor,
                    onPressed: () {
                      activeController.addToQueue(track);
                      _showFeedback(context, 'Added to Play Now queue');
                    },
                  ),
                ],
              ],
            ),
          ),
        ),
        if (trailing != null) ...[
          const SizedBox(width: 8),
          trailing!,
        ],
      ],
    );
  }
}

class _GhostIconButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final Color color;
  final VoidCallback onPressed;

  const _GhostIconButton({
    required this.icon,
    required this.tooltip,
    required this.color,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return IconButton(
      icon: Icon(icon, size: 20, color: color),
      tooltip: tooltip,
      onPressed: onPressed,
      constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
      padding: const EdgeInsets.all(6),
      visualDensity: VisualDensity.compact,
    );
  }
}

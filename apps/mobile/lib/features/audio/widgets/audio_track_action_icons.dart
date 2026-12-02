import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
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

/// Shared unboxed ghost action icons row (Download, Watch Video, Share) used
/// by both the always-expanded track list item and the mini audio player.
class AudioTrackActionIcons extends StatelessWidget {
  final AudioTrack track;
  final int positionSeconds;
  final Widget? trailing;

  const AudioTrackActionIcons({
    super.key,
    required this.track,
    required this.positionSeconds,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);
    final hasVideo =
        track.youtubeVideoId != null && track.youtubeVideoId!.isNotEmpty;

    return Row(
      children: [
        AudioTrackDownloadControl(track: track, compact: true),
        if (hasVideo) ...[
          const SizedBox(width: 8),
          _GhostIconButton(
            icon: Icons.videocam_outlined,
            tooltip: 'Watch video',
            color: tokens.onSurfaceMuted,
            onPressed: () => openTrackVideo(context, track, positionSeconds),
          ),
        ],
        const SizedBox(width: 8),
        _GhostIconButton(
          icon: Icons.share_outlined,
          tooltip: 'Share',
          color: tokens.onSurfaceMuted,
          onPressed: () => shareAudioTrack(track),
        ),
        if (trailing != null) ...[
          const Spacer(),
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
      icon: Icon(icon, size: 18, color: color),
      tooltip: tooltip,
      onPressed: onPressed,
      constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
      padding: const EdgeInsets.all(2),
      visualDensity: VisualDensity.compact,
    );
  }
}

import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import '../../features/playlists/services/playlist_service.dart';
import '../../features/playlists/services/watch_later_service.dart';
import '../../features/profile/user_service.dart';

/// Shared thumbnail overlays for Video and Short cards:
/// - Top-left status badges (**Watched** or **N% · In progress**, plus
///   **Watch Later** and **Playlist** name badges when saved).
/// - Bottom 5dp progress bar when playback progress is > 3%.
class VideoWatchedOverlays extends StatelessWidget {
  final String videoId;
  final String? duration;
  final int? durationSeconds;
  final bool compact;
  final double badgeTopOffset;
  final double badgeLeftOffset;
  final WatchLaterService? watchLaterService;
  final PlaylistService? playlistService;
  final bool showWatchStatusBadges;

  const VideoWatchedOverlays({
    super.key,
    required this.videoId,
    this.duration,
    this.durationSeconds,
    this.compact = false,
    this.badgeTopOffset = 8.0,
    this.badgeLeftOffset = 8.0,
    this.watchLaterService,
    this.playlistService,
    this.showWatchStatusBadges = true,
  });

  @override
  Widget build(BuildContext context) {
    final userService = UserService();
    final watchLater = watchLaterService ?? WatchLaterService.instance;
    final playlistSvc = playlistService ?? PlaylistService.instance;

    return ListenableBuilder(
      listenable: Listenable.merge([userService, watchLater, playlistSvc]),
      builder: (context, _) {
        final watched = userService.isWatched(
          videoId,
          duration: duration,
          durationSeconds: durationSeconds,
        );
        final progress = userService.progressFraction(
          videoId,
          duration: duration,
          durationSeconds: durationSeconds,
        );
        final isWatchLater = watchLater.isWatchLater(videoId);
        final playlists = playlistSvc.playlistsContainingVideo(videoId);

        if (!watched &&
            progress <= 0 &&
            !isWatchLater &&
            playlists.isEmpty) {
          return const SizedBox.shrink();
        }

        final tokens = context.tokens;
        final badges = <Widget>[
          if (showWatchStatusBadges && watched)
            _ThumbnailBadge(
              icon: Icons.check_circle_rounded,
              label: 'Watched',
              compact: compact,
              iconColor: context.accent,
              tokens: tokens,
            )
          else if (showWatchStatusBadges && progress > 0)
            _ThumbnailBadge(
              icon: Icons.timelapse_rounded,
              label: '${(progress * 100).round().clamp(1, 99)}% · In progress',
              compact: compact,
              iconColor: context.accent,
              tokens: tokens,
            ),
          if (isWatchLater)
            _ThumbnailBadge(
              icon: Icons.watch_later_rounded,
              label: 'Watch Later',
              compact: compact,
              iconColor: context.accent,
              tokens: tokens,
            ),
          if (playlists.isNotEmpty)
            _ThumbnailBadge(
              icon: Icons.playlist_play_rounded,
              label: playlists.length > 1
                  ? '${playlists.first.title} +${playlists.length - 1}'
                  : playlists.first.title,
              compact: compact,
              iconColor: context.accent,
              tokens: tokens,
              maxLabelWidth: compact ? 84 : 120,
            ),
        ];

        return Stack(
          fit: StackFit.expand,
          children: [
            if (badges.isNotEmpty)
              Positioned(
                top: badgeTopOffset,
                left: badgeLeftOffset,
                right: compact ? 4 : 8,
                child: Wrap(
                  spacing: compact ? 4 : 5,
                  runSpacing: 4,
                  children: badges,
                ),
              ),
            if (progress > 0)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: SizedBox(
                  height: 5,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      ColoredBox(color: tokens.scrim.withValues(alpha: 0.35)),
                      FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: progress,
                        child: ColoredBox(color: context.accent),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// Shared translucent accent-tinted decoration for badges overlaid on video
/// and short thumbnails. Keeps white [AppTokens.onScrim] text readable across
/// all 7 accent colors while preserving a subtle translucent tint.
BoxDecoration thumbnailBadgeDecoration(
  BuildContext context, {
  double borderRadius = 6,
  bool showBorder = false,
}) {
  final tokens = context.tokens;
  return BoxDecoration(
    color: Color.alphaBlend(
      context.accent.withValues(alpha: 0.42),
      tokens.scrim.withValues(alpha: 0.72),
    ),
    borderRadius: BorderRadius.circular(borderRadius),
    border: showBorder
        ? Border.all(
            color: context.accent.withValues(alpha: 0.65),
            width: 0.8,
          )
        : null,
  );
}

class _ThumbnailBadge extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool compact;
  final Color iconColor;
  final AppTokens tokens;
  final double? maxLabelWidth;

  const _ThumbnailBadge({
    required this.icon,
    required this.label,
    required this.compact,
    required this.iconColor,
    required this.tokens,
    this.maxLabelWidth,
  });

  @override
  Widget build(BuildContext context) {
    final text = Text(
      label,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        color: tokens.onScrim,
        fontSize: compact ? 9.5 : 11,
        fontWeight: FontWeight.w700,
      ),
    );

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 5 : 7,
        vertical: compact ? 2 : 3,
      ),
      decoration: thumbnailBadgeDecoration(
        context,
        borderRadius: compact ? 4 : 6,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            icon,
            size: compact ? 11 : 13,
            color: tokens.onScrim,
          ),
          const SizedBox(width: 3),
          if (maxLabelWidth != null)
            Flexible(
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: maxLabelWidth!),
                child: text,
              ),
            )
          else
            Flexible(child: text),
        ],
      ),
    );
  }
}

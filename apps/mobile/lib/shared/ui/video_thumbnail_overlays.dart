import 'dart:ui';

import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import '../../features/playlists/services/playlist_service.dart';
import '../../features/playlists/services/watch_later_service.dart';
import '../../features/profile/user_service.dart';

/// Shared thumbnail overlays for Video and Short cards:
/// - Top-start status badges (**Watched** or **N% · In progress**, plus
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
  final bool showWatchLaterBadge;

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
    this.showWatchLaterBadge = true,
  });

  @override
  Widget build(BuildContext context) {
    final userService = UserService();
    final watchLater = watchLaterService ?? WatchLaterService.instance;
    final playlistSvc = playlistService ?? PlaylistService.instance;

    return ListenableBuilder(
      listenable: Listenable.merge([
        userService,
        if (showWatchLaterBadge) watchLater,
        playlistSvc,
      ]),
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
        final inProgress = userService.isVideoInProgress(
          videoId,
          duration: duration,
          durationSeconds: durationSeconds,
        );
        final isWatchLater =
            showWatchLaterBadge && watchLater.isWatchLater(videoId);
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
            ),
          if (showWatchStatusBadges && inProgress)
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
              iconColor: tokens.watchLater,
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
              PositionedDirectional(
                top: badgeTopOffset,
                start: badgeLeftOffset,
                end: compact ? 4 : 8,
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

/// Shared smoked frosted-glass decoration for badges overlaid on video and
/// short thumbnails. Uses a subtle translucent scrim gradient, specular hairline
/// border, and soft elevation shadow so white [AppTokens.onScrim] text stays
/// crisp over any thumbnail.
BoxDecoration thumbnailBadgeDecoration(
  BuildContext context, {
  double borderRadius = 6,
  bool showBorder = false,
}) {
  final tokens = context.tokens;
  return BoxDecoration(
    gradient: LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: [
        tokens.scrim.withValues(alpha: 0.46),
        tokens.scrim.withValues(alpha: 0.66),
      ],
    ),
    borderRadius: BorderRadius.circular(borderRadius),
    border: Border.all(
      color: tokens.onScrim.withValues(alpha: showBorder ? 0.28 : 0.18),
      width: 0.8,
    ),
    boxShadow: [
      BoxShadow(
        color: tokens.scrim.withValues(alpha: 0.22),
        blurRadius: 6,
        offset: const Offset(0, 2),
      ),
    ],
  );
}

/// Frosted-glass badge container for video and short thumbnail overlays.
class ThumbnailGlassBadge extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final double borderRadius;
  final bool showBorder;
  final double blurSigma;

  const ThumbnailGlassBadge({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
    this.borderRadius = 6,
    this.showBorder = false,
    this.blurSigma = 8,
  });

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(borderRadius);
    return ClipRRect(
      borderRadius: radius,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: blurSigma, sigmaY: blurSigma),
        child: Container(
          padding: padding,
          decoration: thumbnailBadgeDecoration(
            context,
            borderRadius: borderRadius,
            showBorder: showBorder,
          ),
          child: child,
        ),
      ),
    );
  }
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

    return ThumbnailGlassBadge(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 5 : 7,
        vertical: compact ? 2 : 3,
      ),
      borderRadius: compact ? 4 : 6,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            icon,
            size: compact ? 11 : 13,
            color: iconColor,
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

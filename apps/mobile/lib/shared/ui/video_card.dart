import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/models/video.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/utils/formatters.dart';
import '../../features/playlists/services/watch_later_service.dart';
import '../../features/profile/user_service.dart';
import 'channel_avatar.dart';
import 'video_options_bottom_sheet.dart';
import 'video_thumbnail_overlays.dart';

class VideoCard extends StatelessWidget {
  final Video video;
  final VoidCallback? onTap;
  final VoidCallback? onOptionTap;
  final bool showActions;

  const VideoCard({
    super.key,
    required this.video,
    this.onTap,
    this.onOptionTap,
    this.showActions = true,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return InkWell(
      onTap: onTap ?? () => context.push('/watch/${video.id}', extra: video),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Thumbnail with duration badge
          Stack(
            children: [
              AspectRatio(
                aspectRatio: 16 / 9,
                child: CachedNetworkImage(
                  imageUrl: video.thumbnailUrl,
                  fit: BoxFit.cover,
                  placeholder: (context, url) => Container(color: tokens.surfaceVariant),
                  errorWidget: (context, url, error) => Container(
                    color: tokens.surfaceVariant,
                    child: Icon(Icons.broken_image, color: tokens.onSurfaceDisabled),
                  ),
                ),
              ),
              if (video.duration != null && video.duration!.isNotEmpty && video.duration != '0:00')
                Positioned(
                  right: 8,
                  bottom: 8,
                  child: ThumbnailGlassBadge(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    borderRadius: 4,
                    child: Text(
                      video.duration!,
                      style: TextStyle(
                        color: tokens.onScrim,
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              if (video.isLive)
                Positioned(
                  right: 8,
                  bottom: 8,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.error,
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.sensors, color: Theme.of(context).colorScheme.onError, size: 12),
                        const SizedBox(width: 4),
                        Text(
                          'LIVE',
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.onError,
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              Positioned.fill(
                child: VideoWatchedOverlays(
                  videoId: video.id,
                  duration: video.duration,
                ),
              ),
            ],
          ),

          // Details (Title row, then Avatar + Channel & metadata + Menu row)
          Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  video.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                    height: 1.25,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    ChannelAvatar(
                      avatarUrl: video.channelAvatarUrl,
                      channelTitle: video.channelTitle,
                      radius: 18,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            video.groupName != null && video.groupName!.isNotEmpty
                                ? '${video.channelTitle} · ${video.groupName}'
                                : video.channelTitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            Formatters.formatPublishedAndViews(
                              video.publishedAt,
                              video.viewCount,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (showActions) ...[
                      ListenableBuilder(
                        listenable: Listenable.merge([
                          UserService(),
                          WatchLaterService.instance,
                        ]),
                        builder: (context, _) {
                          final isFavourite =
                              UserService().isVideoFavourite(video.id);
                          final inWatchLater =
                              WatchLaterService.instance.isWatchLater(video.id);
                          return Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                icon: Icon(
                                  isFavourite
                                      ? Icons.favorite_rounded
                                      : Icons.favorite_border_rounded,
                                  size: 18,
                                  color: isFavourite
                                      ? tokens.favourite
                                      : tokens.onSurfaceMuted,
                                ),
                                tooltip: isFavourite
                                    ? 'Remove from Favourites'
                                    : 'Save to Favourites',
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(
                                    minWidth: 28, minHeight: 36),
                                style: IconButton.styleFrom(
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  minimumSize: const Size(28, 36),
                                  padding: EdgeInsets.zero,
                                ),
                                onPressed: () async {
                                  final messenger = ScaffoldMessenger.of(context);
                                  final nextFavourite = !isFavourite;
                                  await UserService().setVideoFavourite(
                                    video.id,
                                    nextFavourite,
                                    video: video,
                                  );
                                  messenger.hideCurrentSnackBar();
                                  messenger.showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        nextFavourite
                                            ? 'Saved to Favourites'
                                            : 'Removed from Favourites',
                                      ),
                                      behavior: SnackBarBehavior.floating,
                                      duration: const Duration(seconds: 2),
                                    ),
                                  );
                                },
                              ),
                              IconButton(
                                icon: Icon(
                                  inWatchLater
                                      ? Icons.watch_later_rounded
                                      : Icons.watch_later_outlined,
                                  size: 18,
                                  color: inWatchLater
                                      ? tokens.watchLater
                                      : tokens.onSurfaceMuted,
                                ),
                                tooltip: inWatchLater
                                    ? 'Remove from Watch Later'
                                    : 'Save to Watch Later',
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(
                                    minWidth: 28, minHeight: 36),
                                style: IconButton.styleFrom(
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  minimumSize: const Size(28, 36),
                                  padding: EdgeInsets.zero,
                                ),
                                onPressed: () async {
                                  final messenger = ScaffoldMessenger.of(context);
                                  final saved = await WatchLaterService.instance
                                      .toggleWatchLater(video);
                                  messenger.hideCurrentSnackBar();
                                  messenger.showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        saved
                                            ? 'Saved to Watch Later'
                                            : 'Removed from Watch Later',
                                      ),
                                      behavior: SnackBarBehavior.floating,
                                      duration: const Duration(seconds: 2),
                                    ),
                                  );
                                },
                              ),
                            ],
                          );
                        },
                      ),
                      IconButton(
                        tooltip: 'Video options',
                        icon: const Icon(Icons.more_vert, size: 18),
                        padding: EdgeInsets.zero,
                        constraints:
                            const BoxConstraints(minWidth: 28, minHeight: 36),
                        style: IconButton.styleFrom(
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          minimumSize: const Size(28, 36),
                          padding: EdgeInsets.zero,
                        ),
                        onPressed: () {
                          if (onOptionTap != null) {
                            onOptionTap!();
                          } else {
                            VideoOptionsBottomSheet.show(
                              context,
                              video: video,
                            );
                          }
                        },
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Compact vertical video card for `medium`/`expanded` grid feeds.
class VideoGridCard extends StatelessWidget {
  final Video video;
  final VoidCallback? onTap;
  final VoidCallback? onOptionTap;
  final bool showOptionsButton;

  const VideoGridCard({
    super.key,
    required this.video,
    this.onTap,
    this.onOptionTap,
    this.showOptionsButton = true,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return InkWell(
      onTap: onTap ?? () => context.push('/watch/${video.id}', extra: video),
      borderRadius: BorderRadius.circular(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  CachedNetworkImage(
                    imageUrl: video.thumbnailUrl,
                    fit: BoxFit.cover,
                    placeholder: (context, url) =>
                        Container(color: tokens.surfaceVariant),
                    errorWidget: (context, url, error) => Container(
                      color: tokens.surfaceVariant,
                      child: Icon(
                        Icons.broken_image,
                        color: tokens.onSurfaceDisabled,
                      ),
                    ),
                  ),
                  VideoWatchedOverlays(
                    videoId: video.id,
                    duration: video.duration,
                    compact: true,
                    badgeTopOffset: 6,
                    badgeLeftOffset: 6,
                  ),
                  if (video.duration != null &&
                      video.duration!.isNotEmpty &&
                      video.duration != '0:00')
                    Positioned(
                      right: 6,
                      bottom: 6,
                      child: ThumbnailGlassBadge(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 5,
                          vertical: 1,
                        ),
                        borderRadius: 4,
                        child: Text(
                          video.duration!,
                          style: TextStyle(
                            color: tokens.onScrim,
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              video.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
                height: 1.25,
              ),
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Text(
                  Formatters.formatPublishedAndViews(
                    video.publishedAt,
                    video.viewCount,
                    channelTitle: video.groupName != null && video.groupName!.isNotEmpty
                        ? '${video.channelTitle} · ${video.groupName}'
                        : video.channelTitle,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted),
                ),
              ),
              if (showOptionsButton)
                IconButton(
                  tooltip: 'Video options',
                  icon: Icon(Icons.more_vert, size: 16, color: tokens.onSurfaceMuted),
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  onPressed: () {
                    if (onOptionTap != null) {
                      onOptionTap!();
                    } else {
                      VideoOptionsBottomSheet.show(
                        context,
                        video: video,
                      );
                    }
                  },
                ),
            ],
          ),
        ],
      ),
    );
  }
}

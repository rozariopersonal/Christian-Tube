import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/models/video.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/utils/formatters.dart';
import 'video_options_bottom_sheet.dart';
import 'video_thumbnail_overlays.dart';

class SearchVideoCard extends StatelessWidget {
  final Video video;

  const SearchVideoCard({super.key, required this.video});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return InkWell(
      onTap: () => context.push('/watch/${video.id}', extra: video),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Left Thumbnail
            SizedBox(
              width: 140,
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: CachedNetworkImage(
                        imageUrl: video.thumbnailUrl,
                        fit: BoxFit.cover,
                      ),
                    ),
                    if (video.duration != null && video.duration!.isNotEmpty && video.duration != '0:00')
                      Positioned(
                        right: 4,
                        bottom: 4,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                          decoration: BoxDecoration(
                            color: tokens.scrim,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            video.duration!,
                            style: TextStyle(color: tokens.onScrim, fontSize: 10),
                          ),
                        ),
                      ),
                    VideoWatchedOverlays(
                      videoId: video.id,
                      duration: video.duration,
                      compact: true,
                      badgeTopOffset: 4,
                      badgeLeftOffset: 4,
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 12),
            // Right Metadata
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    video.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      height: 1.2,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    video.channelTitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    Formatters.formatPublishedAndViews(
                      video.publishedAt,
                      video.viewCount,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted, fontSize: 13),
                  ),
                ],
              ),
            ),
            IconButton(
              icon: Icon(Icons.more_vert, size: 18, color: tokens.onSurfaceMuted),
              tooltip: 'More options',
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              visualDensity: VisualDensity.compact,
              onPressed: () => VideoOptionsBottomSheet.show(context, video: video),
            ),
          ],
        ),
      ),
    );
  }
}

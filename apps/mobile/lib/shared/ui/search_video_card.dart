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
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final bool isSelectionMode;
  final bool isSelected;

  const SearchVideoCard({
    super.key,
    required this.video,
    this.onTap,
    this.onLongPress,
    this.isSelectionMode = false,
    this.isSelected = false,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Material(
        color: isSelected
            ? context.accent.withValues(alpha: 0.10)
            : tokens.surface,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          onTap: onTap ?? () => context.push('/watch/${video.id}', extra: video),
          onLongPress: onLongPress,
          borderRadius: BorderRadius.circular(12),
          child: Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: isSelected ? context.accent : tokens.surfaceBorder,
                width: isSelected ? 1.5 : 1,
              ),
            ),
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
                          borderRadius: BorderRadius.circular(8),
                          child: CachedNetworkImage(
                            imageUrl: video.thumbnailUrl,
                            fit: BoxFit.cover,
                            placeholder: (_, __) =>
                                Container(color: tokens.surfaceVariant),
                            errorWidget: (_, __, ___) => Container(
                              color: tokens.surfaceVariant,
                              child: Icon(
                                Icons.broken_image_outlined,
                                color: tokens.onSurfaceDisabled,
                              ),
                            ),
                          ),
                        ),
                        if (video.duration != null &&
                            video.duration!.isNotEmpty &&
                            video.duration != '0:00')
                          Positioned(
                            right: 4,
                            bottom: 4,
                            child: ThumbnailGlassBadge(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 4,
                                vertical: 2,
                              ),
                              borderRadius: 4,
                              child: Text(
                                video.duration!,
                                style: TextStyle(
                                  color: tokens.onScrim,
                                  fontSize: 10,
                                ),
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
                        if (isSelectionMode)
                          Positioned(
                            left: 6,
                            bottom: 6,
                            child: Container(
                              width: 22,
                              height: 22,
                              decoration: BoxDecoration(
                                color: isSelected
                                    ? context.accent
                                    : tokens.scrim.withValues(alpha: 0.65),
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: tokens.onScrim,
                                  width: 1.5,
                                ),
                              ),
                              child: isSelected
                                  ? Icon(
                                      Icons.check_rounded,
                                      size: 14,
                                      color: tokens.onScrim,
                                    )
                                  : null,
                            ),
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
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),
                if (!isSelectionMode)
                  IconButton(
                    icon: Icon(
                      Icons.more_vert,
                      size: 18,
                      color: tokens.onSurfaceMuted,
                    ),
                    tooltip: 'More options',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(
                      minWidth: 32,
                      minHeight: 32,
                    ),
                    visualDensity: VisualDensity.compact,
                    onPressed: () =>
                        VideoOptionsBottomSheet.show(context, video: video),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

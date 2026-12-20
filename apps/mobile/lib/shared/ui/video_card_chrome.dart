import 'package:flutter/material.dart';

import '../../core/models/video.dart';
import '../../core/theme/app_tokens.dart';
import 'video_thumbnail_overlays.dart';

/// Passive thumbnail metadata. A live stream shows Live instead of duration.
class VideoThumbnailLabel extends StatelessWidget {
  final Video video;
  final bool compact;

  const VideoThumbnailLabel({
    super.key,
    required this.video,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    final duration = video.duration?.trim() ?? '';
    if (!video.isLive && (duration.isEmpty || duration == '0:00')) {
      return const SizedBox.shrink();
    }

    final colors = Theme.of(context).colorScheme;
    final foreground = video.isLive ? colors.onError : context.tokens.onScrim;
    final inset = compact ? 4.0 : 8.0;
    final padding = EdgeInsets.symmetric(
      horizontal: compact ? 4 : 6,
      vertical: 2,
    );
    final text = Text(
      video.isLive ? 'LIVE' : duration,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        color: foreground,
        fontSize: compact ? 10 : 11,
        fontWeight: video.isLive ? FontWeight.bold : FontWeight.w600,
      ),
    );
    return PositionedDirectional(
      start: inset,
      end: inset,
      bottom: compact ? 6 : inset,
      child: Align(
        alignment: AlignmentDirectional.bottomEnd,
        child: video.isLive
            ? DecoratedBox(
                decoration: BoxDecoration(
                  color: colors.error,
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Padding(
                  padding: padding,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.sensors, color: foreground, size: 12),
                      const SizedBox(width: 4),
                      Flexible(child: text),
                    ],
                  ),
                ),
              )
            : ThumbnailGlassBadge(
                borderRadius: 4,
                padding: padding,
                child: text,
              ),
      ),
    );
  }
}

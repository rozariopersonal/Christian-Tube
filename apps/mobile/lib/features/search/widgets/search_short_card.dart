import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/models/short.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/ui/video_thumbnail_overlays.dart';

/// Self-contained 9:16 poster card for Shorts search results.
///
/// Title and view count are rendered over a bottom `tokens.scrim` gradient
/// (`AGENTS.md` Theme §5) so text never overflows vertically inside bounded
/// horizontal strips or grids at elevated text scale.
class SearchShortCard extends StatelessWidget {
  final Short short;
  final VoidCallback? onTap;
  final bool dimmed;

  const SearchShortCard({
    super.key,
    required this.short,
    this.onTap,
    this.dimmed = false,
  });

  String? _formattedDuration() {
    final durSec = short.durationSeconds > 0
        ? short.durationSeconds
        : Short.parseDurationInSeconds(short.duration);
    if (durSec <= 0) return null;
    return Formatters.formatDuration(Duration(seconds: durSec));
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final durationLabel = _formattedDuration();
    final viewsLabel = short.viewCount > 0
        ? '${Formatters.formatViews(short.viewCount)} views'
        : null;

    return AnimatedOpacity(
      duration: const Duration(milliseconds: 140),
      opacity: dimmed ? 0.45 : 1.0,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Material(
          color: tokens.surfaceVariant,
          child: InkWell(
            onTap: dimmed ? null : onTap,
            child: Stack(
              fit: StackFit.expand,
              children: [
                CachedNetworkImage(
                  imageUrl: short.thumbnailUrl,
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
                // Bottom scrim gradient for legible media overlay text
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        stops: const [0.45, 0.78, 1.0],
                        colors: [
                          tokens.scrim.withValues(alpha: 0.0),
                          tokens.scrim.withValues(alpha: 0.55),
                          tokens.scrim.withValues(alpha: 0.88),
                        ],
                      ),
                    ),
                  ),
                ),
                if (durationLabel != null)
                  Positioned(
                    top: 6,
                    right: 6,
                    child: ThumbnailGlassBadge(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 5,
                        vertical: 2,
                      ),
                      borderRadius: 4,
                      child: Text(
                        durationLabel,
                        style: TextStyle(
                          color: tokens.onScrim,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  left: 8,
                  right: 8,
                  bottom: 8,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        short.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: tokens.onScrim,
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          height: 1.2,
                        ),
                      ),
                      if (viewsLabel != null) ...[
                        const SizedBox(height: 2),
                        Text(
                          viewsLabel,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: tokens.onScrimMuted,
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

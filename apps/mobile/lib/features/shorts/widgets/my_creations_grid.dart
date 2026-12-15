import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/models/local_short_item.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/ui/video_thumbnail_overlays.dart';

class MyCreationsGrid extends StatelessWidget {
  final List<LocalShortItem> items;
  final Future<void> Function() onRefresh;
  final Function(int index) onShortTap;
  final Function(LocalShortItem item) onDeleteTap;
  final VoidCallback? onBackToShorts;
  final bool showHeader;

  const MyCreationsGrid({
    super.key,
    required this.items,
    required this.onRefresh,
    required this.onShortTap,
    required this.onDeleteTap,
    this.onBackToShorts,
    this.showHeader = true,
  });

  @override
  Widget build(BuildContext context) {
    final count = items.length;
    return RefreshIndicator(
      color: context.accent,
      backgroundColor: context.tokens.surface,
      onRefresh: onRefresh,
      child: CustomScrollView(
        physics: const BouncingScrollPhysics(),
        slivers: [
          if (showHeader)
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
              sliver: SliverConstrainedCrossAxis(
                maxExtent: 1080,
                sliver: SliverToBoxAdapter(
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '$count ${count == 1 ? 'Contribution' : 'Contributions'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: context.tokens.onSurfaceMuted,
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      if (onBackToShorts != null)
                        TextButton.icon(
                          onPressed: onBackToShorts,
                          icon: Icon(
                            Icons.video_library_outlined,
                            size: 16,
                            color: context.accent,
                          ),
                          label: Text(
                            'Back to Shorts',
                            style: TextStyle(
                              color: context.accent,
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        )
                      else
                        TextButton.icon(
                          onPressed: onRefresh,
                          icon: Icon(
                            Icons.sync,
                            size: 16,
                            color: context.accent,
                          ),
                          label: Text(
                            'Refresh',
                            style: TextStyle(
                              color: context.accent,
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            )
          else
            const SliverToBoxAdapter(child: SizedBox(height: 6)),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverConstrainedCrossAxis(
              maxExtent: 1080,
              sliver: SliverGrid(
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: gridColumnsFor(
                    context,
                    compact: 2,
                    medium: 3,
                    expanded: 5,
                  ),
                  childAspectRatio: 9 / 16,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                ),
                delegate: SliverChildBuilderDelegate(
                  (context, index) {
                    final item = items[index];
                    return CreationGridCard(
                      item: item,
                      index: index,
                      onTap: () => onShortTap(index),
                      onDeleteTap: () => onDeleteTap(item),
                    );
                  },
                  childCount: items.length,
                ),
              ),
            ),
          ),
          const SliverToBoxAdapter(child: SizedBox(height: 80)),
        ],
      ),
    );
  }
}

class CreationGridCard extends StatelessWidget {
  final LocalShortItem item;
  final int index;
  final VoidCallback onTap;
  final VoidCallback onDeleteTap;

  const CreationGridCard({
    super.key,
    required this.item,
    required this.index,
    required this.onTap,
    required this.onDeleteTap,
  });

  @override
  Widget build(BuildContext context) {
    final durSec = (item.clipEndTime - item.clipStartTime).toInt();
    final isPublished = item.status == ShortCreationStatus.published;
    final statusColor = item.resolveStatusColor(context);

    return GestureDetector(
      onTap: onTap,
      onLongPress: isPublished ? null : onDeleteTap,
      child: Container(
        decoration: BoxDecoration(
          color: context.tokens.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isPublished
                ? context.tokens.surfaceBorder
                : statusColor.withValues(alpha: 0.75),
            width: isPublished ? 1.0 : 1.5,
          ),
          boxShadow: [
            BoxShadow(
              color: context.tokens.scrim.withValues(alpha: 0.25),
              blurRadius: 6,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Thumbnail
            if (item.sourceVideoThumbnail != null &&
                item.sourceVideoThumbnail!.isNotEmpty)
              CachedNetworkImage(
                imageUrl: item.sourceVideoThumbnail!,
                fit: BoxFit.cover,
                placeholder: (_, __) =>
                    Container(color: context.tokens.background),
                errorWidget: (_, __, ___) => Container(
                  color: context.tokens.background,
                  child: Center(
                    child: Icon(
                      Icons.movie,
                      color: context.tokens.onSurfaceDisabled,
                      size: 36,
                    ),
                  ),
                ),
              )
            else
              Container(
                color: context.tokens.background,
                child: Center(
                  child: Icon(
                    Icons.movie,
                    color: context.tokens.onSurfaceDisabled,
                    size: 36,
                  ),
                ),
              ),

            // Subtle Gradient Overlay
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    context.tokens.scrim.withValues(alpha: 0.47),
                    context.tokens.scrim.withValues(alpha: 0.0),
                    context.tokens.scrim.withValues(alpha: 0.87),
                  ],
                  stops: const [0.0, 0.4, 1.0],
                ),
              ),
            ),

            // Top Status Badge Chip
            Positioned(
              top: 8,
              left: 8,
              child: CreationGridBadge(item: item),
            ),

            // Duration Badge & Cancel/Delete Icon Top-Right (Submitted & Failed only)
            Positioned(
              top: 8,
              right: 8,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ThumbnailGlassBadge(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 3,
                    ),
                    borderRadius: 6,
                    child: Text(
                      Formatters.formatDuration(
                        Duration(seconds: durSec > 0 ? durSec : 60),
                      ),
                      style: TextStyle(
                        color: context.tokens.onScrim,
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  if (!isPublished) ...[
                    const SizedBox(width: 4),
                    Semantics(
                      button: true,
                      label: item.status == ShortCreationStatus.submitted
                          ? 'Cancel Request'
                          : 'Remove Contribution',
                      child: GestureDetector(
                        onTap: onDeleteTap,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: context.tokens.scrim.withValues(alpha: 0.6),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            item.status == ShortCreationStatus.submitted
                                ? Icons.close_rounded
                                : Icons.delete_outline,
                            size: 14,
                            color: context.tokens.onScrimMuted,
                          ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            // Center Status / Play Indicator
            Center(
              child: isPublished
                  ? Icon(
                      Icons.play_circle_fill,
                      color: context.tokens.onScrimMuted,
                      size: 38,
                    )
                  : Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: context.tokens.scrim.withValues(alpha: 0.62),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        item.status == ShortCreationStatus.submitted
                            ? Icons.schedule_rounded
                            : Icons.error_outline_rounded,
                        color: statusColor,
                        size: 28,
                      ),
                    ),
            ),

            // Bottom Title & Sermon Source
            Positioned(
              left: 10,
              right: 10,
              bottom: 10,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    item.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: context.tokens.onScrim,
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      shadows: [
                        Shadow(color: context.tokens.scrim, blurRadius: 4),
                      ],
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item.sourceVideoTitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: context.tokens.onScrimMuted,
                      fontSize: 10,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class CreationGridBadge extends StatelessWidget {
  final LocalShortItem item;

  const CreationGridBadge({super.key, required this.item});

  @override
  Widget build(BuildContext context) {
    final color = item.resolveStatusColor(context);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
      decoration: BoxDecoration(
        color: context.tokens.scrim.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.75), width: 1.2),
        boxShadow: [
          BoxShadow(
            color: color.withValues(alpha: 0.25),
            blurRadius: 6,
            spreadRadius: 0.5,
          ),
          BoxShadow(
            color: context.tokens.scrim.withValues(alpha: 0.4),
            blurRadius: 4,
            offset: const Offset(0, 1),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            item.statusIcon,
            size: 11,
            color: color,
          ),
          const SizedBox(width: 5),
          Text(
            item.statusLabel,
            style: TextStyle(
              color: context.tokens.onScrim,
              fontSize: 10,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}

class CreationStatusChip extends StatelessWidget {
  final LocalShortItem item;
  final VoidCallback? onRetry;

  const CreationStatusChip({
    super.key,
    required this.item,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    final color = item.resolveStatusColor(context);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
      decoration: BoxDecoration(
        color: context.tokens.scrim.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.8), width: 1.2),
        boxShadow: [
          BoxShadow(
            color: color.withValues(alpha: 0.3),
            blurRadius: 10,
            spreadRadius: 1,
            offset: const Offset(0, 2),
          ),
          BoxShadow(
            color: context.tokens.scrim.withValues(alpha: 0.4),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            item.statusIcon,
            size: 14,
            color: color,
          ),
          const SizedBox(width: 8),
          Text(
            item.statusLabel,
            style: TextStyle(
              color: context.tokens.onScrim,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class NonPlayableShortCard extends StatelessWidget {
  final LocalShortItem item;
  final VoidCallback? onRetry;
  final VoidCallback onClose;

  const NonPlayableShortCard({
    super.key,
    required this.item,
    this.onRetry,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final color = item.resolveStatusColor(context);
    final isFailed = item.status == ShortCreationStatus.failed;

    return Stack(
      fit: StackFit.expand,
      children: [
        if (item.sourceVideoThumbnail != null &&
            item.sourceVideoThumbnail!.isNotEmpty)
          CachedNetworkImage(
            imageUrl: item.sourceVideoThumbnail!,
            fit: BoxFit.cover,
            placeholder: (_, __) => Container(color: context.tokens.background),
            errorWidget: (_, __, ___) =>
                Container(color: context.tokens.background),
          )
        else
          Container(color: context.tokens.background),
        Container(
          color: context.tokens.scrim.withValues(alpha: 0.78),
        ),
        Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: context.tokens.surface.withValues(alpha: 0.92),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(
                  color: color.withValues(alpha: 0.75),
                  width: 1.5,
                ),
                boxShadow: [
                  BoxShadow(
                    color: color.withValues(alpha: 0.25),
                    blurRadius: 20,
                    spreadRadius: 2,
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.15),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      item.statusIcon,
                      size: 44,
                      color: color,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    item.title,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: context.tokens.onSurface,
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    item.statusDisplay,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: isFailed
                          ? Theme.of(context).colorScheme.error
                          : context.tokens.onSurfaceMuted,
                      fontSize: 13,
                      height: 1.3,
                    ),
                  ),
                  const SizedBox(height: 20),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: context.tokens.onSurface,
                      side: BorderSide(color: context.tokens.surfaceBorder),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(20),
                      ),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 18,
                        vertical: 10,
                      ),
                    ),
                    onPressed: onClose,
                    child: const Text(
                      'Back to Grid',
                      style: TextStyle(fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

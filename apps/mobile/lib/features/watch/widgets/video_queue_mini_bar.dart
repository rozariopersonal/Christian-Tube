import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../playlists/services/playlist_service.dart';
import '../controllers/video_queue_controller.dart';
import 'video_queue_sheet.dart';

/// Compact floating bar showing the active "Play Now" video queue item.
///
/// Docks above the bottom navigation bar (or bottom edge on wide screens),
/// constrained to [kContentMaxWidth], with quick controls to open the queue
/// sheet, skip to the next video, or dismiss the bar.
class VideoQueueMiniBar extends StatelessWidget {
  final VideoQueueController? controller;
  final PlaylistService? playlistService;
  final VoidCallback? onTap;

  const VideoQueueMiniBar({
    super.key,
    this.controller,
    this.playlistService,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final queueController = controller ?? VideoQueueController.instance;

    return ListenableBuilder(
      listenable: queueController,
      builder: (context, _) {
        final state = queueController.state;
        final currentVideo = state.currentVideo;
        if (!state.isMiniBarVisible || currentVideo == null) {
          return const SizedBox.shrink();
        }

        final tokens = context.tokens;
        final theme = Theme.of(context);
        final primary = context.primary;
        final subtitle = 'Play Now · ${state.currentIndex + 1}/${state.count}';

        return Align(
          alignment: Alignment.bottomCenter,
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: kContentMaxWidth),
            child: SafeArea(
              top: false,
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                child: Semantics(
                  label: 'Play Now queue: ${currentVideo.title}',
                  button: true,
                  child: Material(
                    color: tokens.surfaceElevated,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(color: tokens.surfaceBorder),
                    ),
                    elevation: 3,
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: onTap ??
                          () => GoRouter.maybeOf(context)?.push(
                                '/watch/${currentVideo.id}',
                                extra: currentVideo,
                              ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 8,
                        ),
                        child: Row(
                          children: [
                            _MiniBarThumbnail(
                              thumbnailUrl: currentVideo.thumbnailUrl,
                              primary: primary,
                              surfaceVariant: tokens.surfaceVariant,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    currentVideo.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style:
                                        theme.textTheme.bodyMedium?.copyWith(
                                      fontWeight: FontWeight.w600,
                                      color: tokens.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 1),
                                  Text(
                                    subtitle,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: tokens.onSurfaceMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 4),
                            IconButton(
                              icon: Icon(
                                Icons.queue_music_rounded,
                                size: 20,
                                color: tokens.onSurface,
                              ),
                              tooltip: 'Open queue',
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(
                                minWidth: 32,
                                minHeight: 32,
                              ),
                              onPressed: () => showVideoQueueSheet(
                                context,
                                controller: queueController,
                                playlistService: playlistService,
                              ),
                            ),
                            IconButton(
                              icon: Icon(
                                Icons.skip_next_rounded,
                                size: 22,
                                color: state.hasNext
                                    ? tokens.onSurface
                                    : tokens.onSurfaceDisabled,
                              ),
                              tooltip: 'Next video',
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(
                                minWidth: 32,
                                minHeight: 32,
                              ),
                              onPressed: state.hasNext
                                  ? queueController.skipNext
                                  : null,
                            ),
                            IconButton(
                              icon: Icon(
                                Icons.close_rounded,
                                size: 18,
                                color: tokens.onSurfaceMuted,
                              ),
                              tooltip: 'Dismiss queue bar',
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(
                                minWidth: 32,
                                minHeight: 32,
                              ),
                              onPressed: queueController.dismissMiniBar,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _MiniBarThumbnail extends StatelessWidget {
  final String thumbnailUrl;
  final Color primary;
  final Color surfaceVariant;

  const _MiniBarThumbnail({
    required this.thumbnailUrl,
    required this.primary,
    required this.surfaceVariant,
  });

  @override
  Widget build(BuildContext context) {
    Widget fallback() {
      return Container(
        width: 48,
        height: 30,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: surfaceVariant,
          borderRadius: BorderRadius.circular(6),
        ),
        child: Icon(
          Icons.play_circle_fill_rounded,
          size: 18,
          color: primary,
        ),
      );
    }

    if (thumbnailUrl.isEmpty) {
      return fallback();
    }

    return SizedBox(
      width: 48,
      height: 30,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: Image.network(
          thumbnailUrl,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => fallback(),
        ),
      ),
    );
  }
}

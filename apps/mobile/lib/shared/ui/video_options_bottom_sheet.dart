import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/models/video.dart';
import '../../core/config/app_config.dart';
import '../../core/layout/content_width.dart';
import '../../core/link/deep_link_service.dart';
import '../../core/theme/app_tokens.dart';
import '../../features/playlists/services/playlist_service.dart';
import '../../features/playlists/services/watch_later_service.dart';
import '../../features/playlists/widgets/save_to_playlist_sheet.dart';
import '../../features/watch/controllers/video_queue_controller.dart';
import '../../features/watch_plans/widgets/add_to_watch_plan_bottom_sheet.dart';

class VideoOptionsBottomSheet extends StatelessWidget {
  final Video video;
  final VoidCallback? onSaveToPlaylist;
  final VoidCallback? onAddToWatchPlan;
  final VoidCallback? onPlayNow;
  final WatchLaterService? watchLaterService;
  final PlaylistService? playlistService;
  final VideoQueueController? queueController;

  const VideoOptionsBottomSheet({
    super.key,
    required this.video,
    this.onSaveToPlaylist,
    this.onAddToWatchPlan,
    this.onPlayNow,
    this.watchLaterService,
    this.playlistService,
    this.queueController,
  });

  static Future<void> _showAddToWatchPlanSheet(
    BuildContext context,
    Video video,
  ) {
    final tokens = context.tokens;
    return showAdaptiveBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => AddToWatchPlanBottomSheet(video: video),
    );
  }

  static Future<void> show(
    BuildContext context, {
    required Video video,
    VoidCallback? onSaveToPlaylist,
    VoidCallback? onAddToWatchPlan,
    VoidCallback? onPlayNow,
    WatchLaterService? watchLaterService,
    PlaylistService? playlistService,
    VideoQueueController? queueController,
  }) {
    final tokens = context.tokens;
    return showAdaptiveBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => VideoOptionsBottomSheet(
        video: video,
        onSaveToPlaylist: onSaveToPlaylist ??
            () {
              if (!context.mounted) return;
              SaveToPlaylistSheet.show(
                context,
                video: video,
                watchLaterService: watchLaterService,
                playlistService: playlistService,
              );
            },
        onAddToWatchPlan: onAddToWatchPlan ??
            () {
              if (!context.mounted) return;
              _showAddToWatchPlanSheet(context, video);
            },
        onPlayNow: onPlayNow,
        watchLaterService: watchLaterService,
        playlistService: playlistService,
        queueController: queueController,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final wl = watchLaterService ?? WatchLaterService.instance;
    final queue = queueController ?? VideoQueueController.instance;
    final inWatchLater = wl.isWatchLater(video.id);

    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: tokens.onSurfaceDisabled.withValues(alpha: 0.4),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 12),
            ListTile(
              dense: true,
              leading: Icon(Icons.play_arrow_rounded, color: context.primary),
              title: const Text('Play Now'),
              onTap: () {
                final router = GoRouter.maybeOf(context);
                Navigator.pop(context);
                if (onPlayNow != null || router == null) {
                  queue.playNow(video);
                  onPlayNow?.call();
                } else {
                  router.push('/watch/${video.id}', extra: {
                    'video': video,
                    'playNow': true,
                  });
                }
              },
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.playlist_play_rounded),
              title: const Text('Play Next'),
              onTap: () {
                final messenger = ScaffoldMessenger.maybeOf(context);
                queue.playNext(video);
                Navigator.pop(context);
                messenger?.showSnackBar(
                  const SnackBar(
                    content: Text('Added to Play Next'),
                    behavior: SnackBarBehavior.floating,
                    duration: Duration(seconds: 2),
                  ),
                );
              },
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.add_to_queue_rounded),
              title: const Text('Add to Queue'),
              onTap: () {
                final messenger = ScaffoldMessenger.maybeOf(context);
                queue.addToQueue(video);
                Navigator.pop(context);
                messenger?.showSnackBar(
                  const SnackBar(
                    content: Text('Added to Play Now queue'),
                    behavior: SnackBarBehavior.floating,
                    duration: Duration(seconds: 2),
                  ),
                );
              },
            ),
            Divider(height: 1, color: tokens.surfaceBorder),
            ListTile(
              dense: true,
              leading: Icon(
                inWatchLater
                    ? Icons.watch_later_rounded
                    : Icons.watch_later_outlined,
                color: inWatchLater ? tokens.watchLater : null,
              ),
              title: Text(
                inWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later',
              ),
              onTap: () async {
                final messenger = ScaffoldMessenger.of(context);
                Navigator.pop(context);
                final saved = await wl.toggleWatchLater(video);
                messenger.hideCurrentSnackBar();
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(
                      saved ? 'Saved to Watch Later' : 'Removed from Watch Later',
                    ),
                    behavior: SnackBarBehavior.floating,
                    duration: const Duration(seconds: 2),
                  ),
                );
              },
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.playlist_add),
              title: const Text('Save to Playlist'),
              onTap: () {
                Navigator.pop(context);
                if (onSaveToPlaylist != null) {
                  onSaveToPlaylist!();
                } else {
                  SaveToPlaylistSheet.show(
                    context,
                    video: video,
                    watchLaterService: watchLaterService,
                    playlistService: playlistService,
                  );
                }
              },
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.alarm_add),
              title: const Text('Add to Daily Watch Plan'),
              onTap: () {
                final parentContext = Navigator.of(context).context;
                Navigator.pop(context);
                if (onAddToWatchPlan != null) {
                  onAddToWatchPlan!();
                } else {
                  _showAddToWatchPlanSheet(parentContext, video);
                }
              },
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.share_outlined),
              title: const Text('Share Video'),
              onTap: () {
                Navigator.pop(context);
                final shareUrl = DeepLinkService.video(video.id);
                Share.share('Watch "${video.title}" on ${AppConfig.appName}: $shareUrl');
              },
            ),
          ],
        ),
      ),
    );
  }
}

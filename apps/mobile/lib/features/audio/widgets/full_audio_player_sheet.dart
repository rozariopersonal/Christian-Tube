import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/link/deep_link_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../bible/services/bible_audio_service.dart';
import '../controllers/audio_player_controller.dart';
import '../models/playback_state.dart';
import 'full_player_bible_cta.dart';
import 'full_player_controls.dart';
import 'full_player_cover_art.dart';
import 'full_player_error_banner.dart';
import 'full_player_scrubber.dart';
import 'full_player_utility_chips.dart';
import 'playback_queue_sheet.dart';
import 'sleep_timer_sheet.dart';

/// Full-screen audio player page adhering to Material 3 and repository
/// adaptive standards (capping width at 640dp on wide viewports).
class FullAudioPlayerSheet extends StatefulWidget {
  const FullAudioPlayerSheet({super.key});

  static Future<void> show(BuildContext context) {
    return Navigator.of(context, rootNavigator: true).push<void>(
      MaterialPageRoute(
        builder: (_) => const FullAudioPlayerSheet(),
      ),
    );
  }

  @override
  State<FullAudioPlayerSheet> createState() => _FullAudioPlayerSheetState();
}

class _FullAudioPlayerSheetState extends State<FullAudioPlayerSheet> {
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);

    return ListenableBuilder(
      listenable: AudioPlayerController.instance,
      builder: (context, _) {
        final state = AudioPlayerController.instance.state;
        final track = state.currentTrack;
        if (track == null) {
          return Scaffold(
            backgroundColor: tokens.background,
            appBar: AppBar(
              automaticallyImplyLeading: false,
              backgroundColor: tokens.background,
              elevation: 0,
              centerTitle: true,
              title: Text(
                'Now Playing',
                style: theme.textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.music_off_rounded,
                      size: 48,
                      color: tokens.onSurfaceMuted,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'No track playing',
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: () => Navigator.of(context).maybePop(),
                      child: const Text('Close'),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        final isBibleTrack = BibleAudioService.isBibleAudioTrack(track);
        final hasPrevious = AudioPlayerController.instance.canSkipPrevious;
        final hasNext = AudioPlayerController.instance.canSkipNext;

        return Scaffold(
          backgroundColor: tokens.background,
          appBar: AppBar(
            automaticallyImplyLeading: false,
            backgroundColor: tokens.background,
            elevation: 0,
            centerTitle: true,
            title: Text(
              track.seriesTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleMedium?.copyWith(
                color: tokens.onSurface,
                fontWeight: FontWeight.w600,
              ),
            ),
            actions: [
              PopupMenuButton<String>(
                icon: Icon(Icons.more_vert, color: tokens.onSurface),
                tooltip: 'More options',
                color: tokens.surfaceElevated,
                onSelected: (value) {
                  switch (value) {
                    case 'share':
                      final link = DeepLinkService.audioSeries(track.seriesId);
                      Share.share(
                        'Listening to "${track.title}" by ${track.speaker}\n'
                        'Open in ChristianApp: $link',
                        subject: '${track.title} — ${track.seriesTitle}',
                      );
                      break;
                    case 'sleep_timer':
                      showSleepTimerSheet(context);
                      break;
                    case 'view_series':
                      Navigator.of(context).pop();
                      context.push('/audio/series/${track.seriesId}');
                      break;
                  }
                },
                itemBuilder: (ctx) => [
                  _menuItem(
                    ctx,
                    tokens,
                    Icons.share_outlined,
                    isBibleTrack ? 'Share Chapter' : 'Share Sermon',
                    'share',
                  ),
                  _menuItem(ctx, tokens, Icons.bedtime_outlined, 'Sleep Timer', 'sleep_timer'),
                  if (!isBibleTrack)
                    _menuItem(ctx, tokens, Icons.folder_open_outlined, 'View Series', 'view_series'),
                ],
              ),
            ],
          ),
          body: SafeArea(
            child: MaxWidthBox(
              maxWidth: 640,
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: Column(
                  children: [
                    if (state.status == AudioPlaybackStatus.error)
                      FullPlayerErrorBanner(
                        message: state.errorMessage,
                        onRetry: () {
                          AudioPlayerController.instance.playTrack(
                            track,
                            queue: state.queue,
                            resumePositionSec: state.position.inSeconds,
                          );
                        },
                      ),

                      FullPlayerCoverArt(track: track),
                      const SizedBox(height: 24),

                      Text(
                        track.title,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleLarge?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${track.speaker} • ${track.seriesTitle}',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                      const SizedBox(height: 18),

                      FullPlayerScrubber(
                        value: state.progress,
                        duration: state.duration,
                        onScrub: (position) =>
                            AudioPlayerController.instance.seek(position),
                      ),
                      const SizedBox(height: 14),

                      FullPlayerControls(
                        state: state,
                        hasPrevious: hasPrevious,
                        hasNext: hasNext,
                      ),
                      const SizedBox(height: 16),

                      FullPlayerUtilityChips(
                        state: state,
                        onSleepTimer: () => showSleepTimerSheet(context),
                        onQueue: () => showPlaybackQueueSheet(context, state),
                      ),
                      const SizedBox(height: 24),

                      if (track.hasScripture)
                        FullPlayerBibleCta(track: track),
                    ],
                  ),
                ),
              ),
            ),
        );
      },
    );
  }

  PopupMenuItem<String> _menuItem(
    BuildContext ctx,
    AppTokens tokens,
    IconData icon,
    String label,
    String value,
  ) {
    return PopupMenuItem(
      value: value,
      child: Row(
        children: [
          Icon(icon, size: 20, color: tokens.onSurface),
          const SizedBox(width: 12),
          Text(label, style: TextStyle(color: tokens.onSurface)),
        ],
      ),
    );
  }
}
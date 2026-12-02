import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_track.dart';
import '../services/audio_download_service.dart';

/// Per-track download / download-progress / remove control. Hidden on web
/// where native file downloads are unavailable.
class AudioTrackDownloadControl extends StatelessWidget {
  final AudioTrack track;
  final bool compact;

  const AudioTrackDownloadControl({
    super.key,
    required this.track,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    if (kIsWeb) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = context.tokens;
    final downloadService = AudioDownloadService.instance;

    final double iconSize = compact ? 18.0 : 22.0;

    return ListenableBuilder(
      listenable: downloadService,
      builder: (context, _) {
        final entry = downloadService.entryFor(track.id);
        final status = entry?.status ?? AudioDownloadStatus.idle;
        final progress = entry?.progress ?? 0.0;

        switch (status) {
          case AudioDownloadStatus.completed:
            return IconButton(
              icon: Icon(Icons.download_done_rounded, size: iconSize),
              color: theme.colorScheme.primary,
              tooltip: 'Downloaded · Tap to remove',
              onPressed: () => downloadService.removeDownloaded(track.id),
            );
          case AudioDownloadStatus.queued:
          case AudioDownloadStatus.downloading:
            return IconButton(
              icon: SizedBox(
                width: iconSize,
                height: iconSize,
                child: CircularProgressIndicator(
                  value: progress > 0 ? progress : null,
                  strokeWidth: compact ? 1.8 : 2.2,
                  color: theme.colorScheme.primary,
                ),
              ),
              tooltip: 'Downloading ${(progress * 100).round()}% · Tap to pause',
              onPressed: () => downloadService.pauseDownload(track.id),
            );
          case AudioDownloadStatus.paused:
            return IconButton(
              icon: Icon(Icons.play_for_work_rounded, size: iconSize),
              color: theme.colorScheme.primary,
              tooltip: 'Download paused · Tap to resume',
              onPressed: () => downloadService.resumeDownload(track.id),
            );
          case AudioDownloadStatus.failed:
            return IconButton(
              icon: Icon(Icons.error_outline_rounded, size: iconSize),
              color: theme.colorScheme.error,
              tooltip: 'Download failed · Tap to retry',
              onPressed: () => downloadService.retryDownload(track.id),
            );
          case AudioDownloadStatus.idle:
            return IconButton(
              icon: Icon(Icons.download_outlined, size: iconSize),
              color: tokens.onSurfaceMuted,
              tooltip: 'Download for offline',
              onPressed: () => downloadService.downloadTracks([track]),
            );
        }
      },
    );
  }
}

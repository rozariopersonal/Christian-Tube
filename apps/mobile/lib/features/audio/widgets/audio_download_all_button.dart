import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_download_service.dart';

/// Aggregate download control for a series/playlist hero bar.
/// Hidden on web where native file downloads are unavailable.
class AudioDownloadAllButton extends StatelessWidget {
  final List<AudioTrack> tracks;
  final AudioSeries? series;
  final bool circular;

  const AudioDownloadAllButton({
    super.key,
    required this.tracks,
    this.series,
    this.circular = true,
  });

  @override
  Widget build(BuildContext context) {
    if (kIsWeb) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = context.tokens;
    final downloadService = AudioDownloadService.instance;

    return ListenableBuilder(
      listenable: downloadService,
      builder: (context, _) {
        var running = 0;
        var completed = 0;
        var failed = 0;
        for (final track in tracks) {
          final entry = downloadService.entryFor(track.id);
          switch (entry?.status) {
            case AudioDownloadStatus.completed:
              completed++;
              break;
            case AudioDownloadStatus.queued:
            case AudioDownloadStatus.downloading:
              running++;
              break;
            case AudioDownloadStatus.failed:
              failed++;
              break;
            default:
              break;
          }
        }

        final allDownloaded = tracks.isNotEmpty && completed == tracks.length;
        final anyRunning = running > 0;
        final anyFailed = failed > 0;

        IconData icon;
        String tooltip;
        if (allDownloaded) {
          icon = Icons.download_done_rounded;
          tooltip = 'Downloaded';
        } else if (anyRunning) {
          icon = Icons.downloading_rounded;
          tooltip = 'Downloading ($completed/${tracks.length})';
        } else if (anyFailed) {
          icon = Icons.refresh_rounded;
          tooltip = 'Retry failed downloads';
        } else {
          icon = Icons.download_outlined;
          tooltip = 'Download all';
        }

        final VoidCallback? onPressed = tracks.isEmpty
            ? null
            : () {
                if (anyRunning) {
                  downloadService.cancelPending();
                } else if (anyFailed) {
                  downloadService.retryAllFailed();
                } else if (!allDownloaded) {
                  downloadService.downloadTracks(tracks, series: series);
                }
              };

        if (circular) {
          return Tooltip(
            message: tooltip,
            child: InkWell(
              onTap: onPressed,
              customBorder: const CircleBorder(),
              child: Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: allDownloaded || anyRunning
                      ? theme.colorScheme.primary.withValues(alpha: 0.14)
                      : tokens.surfaceVariant,
                  shape: BoxShape.circle,
                ),
                child: anyRunning
                    ? Padding(
                        padding: const EdgeInsets.all(14),
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: theme.colorScheme.primary,
                        ),
                      )
                    : Icon(
                        icon,
                        size: 22,
                        color: allDownloaded
                            ? theme.colorScheme.primary
                            : (anyFailed
                                ? theme.colorScheme.error
                                : tokens.onSurface),
                      ),
              ),
            ),
          );
        }

        return OutlinedButton.icon(
          onPressed: onPressed,
          icon: Icon(icon, size: 18),
          label: Text(tooltip),
        );
      },
    );
  }
}

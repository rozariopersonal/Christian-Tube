import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_track.dart';
import '../services/audio_download_service.dart';

/// Header "Download All" button. Shows aggregate state across the series and
/// downloads any tracks that are not already downloaded locally. Hidden on web
/// where the block-file downloader is unavailable.
class AudioDownloadAllButton extends StatefulWidget {
  final List<AudioTrack> tracks;
  final int? totalTracks;
  final Future<List<AudioTrack>> Function()? resolveAllTracks;

  const AudioDownloadAllButton({
    super.key,
    required this.tracks,
    this.totalTracks,
    this.resolveAllTracks,
  });

  @override
  State<AudioDownloadAllButton> createState() => _AudioDownloadAllButtonState();
}

class _AudioDownloadAllButtonState extends State<AudioDownloadAllButton> {
  bool _resolving = false;

  @override
  Widget build(BuildContext context) {
    // Downloads require a real file system; hide the affordance on web.
    if (kIsWeb) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);
    final downloadService = AudioDownloadService.instance;
    final tracks = widget.tracks;
    final effectiveTotal = widget.totalTracks ?? tracks.length;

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

        final allDownloaded =
            tracks.isNotEmpty && completed >= effectiveTotal;
        final anyRunning = running > 0 || _resolving;
        final anyFailed = failed > 0;

        IconData icon;
        String label;
        Color? bg;
        if (allDownloaded) {
          icon = Icons.download_done;
          label = 'Downloaded';
          bg = theme.colorScheme.primary.withValues(alpha: 0.12);
        } else if (anyRunning) {
          icon = Icons.downloading;
          label = 'Downloading…';
          bg = theme.colorScheme.primary.withValues(alpha: 0.12);
        } else if (anyFailed) {
          icon = Icons.refresh;
          label = 'Retry ($completed done)';
          bg = theme.colorScheme.errorContainer.withValues(alpha: 0.5);
        } else {
          icon = Icons.download_outlined;
          label = 'Download All';
        }

        return OutlinedButton.icon(
          onPressed: allDownloaded || anyRunning
              ? null
              : () async {
                  if (widget.resolveAllTracks != null) {
                    setState(() => _resolving = true);
                  }
                  try {
                    final toDownload = widget.resolveAllTracks != null
                        ? await widget.resolveAllTracks!()
                        : tracks;
                    if (toDownload.isNotEmpty) {
                      await downloadService.downloadTracks(toDownload);
                    }
                  } finally {
                    if (mounted && _resolving) {
                      setState(() => _resolving = false);
                    }
                  }
                },
          style: OutlinedButton.styleFrom(
            backgroundColor: bg,
            foregroundColor: tokens.onSurface,
            minimumSize: const Size(0, 40),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            padding: const EdgeInsets.symmetric(horizontal: 14),
          ),
          icon: Icon(icon, size: 18),
          label: Text(
            label,
            maxLines: 1,
            softWrap: false,
            overflow: TextOverflow.ellipsis,
          ),
        );
      },
    );
  }
}
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_download_all_button.dart';

/// Series detail header: channel/cover artwork, title, track count, description,
/// and single-line Play All + Download All action row.
class AudioSeriesHeader extends StatefulWidget {
  final AudioSeries? series;
  final VoidCallback onPlayAll;
  final Future<List<AudioTrack>> Function()? resolveAllTracks;

  const AudioSeriesHeader({
    super.key,
    required this.series,
    required this.onPlayAll,
    this.resolveAllTracks,
  });

  @override
  State<AudioSeriesHeader> createState() => _AudioSeriesHeaderState();
}

class _AudioSeriesHeaderState extends State<AudioSeriesHeader> {
  bool _descExpanded = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final series = widget.series;
    final coverUrl = (series?.channelThumbnail != null &&
            series!.channelThumbnail!.isNotEmpty)
        ? series.channelThumbnail
        : series?.coverUrl;
    final hasDescription =
        series?.description != null && series!.description.isNotEmpty;
    final displayTrackCount = (series?.trackCount ?? 0) > 0
        ? series!.trackCount
        : (series?.tracks.length ?? 0);

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Cover art — 104×104 with shadow (prefers channel image)
              Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(16),
                  boxShadow: [
                    BoxShadow(
                      color: theme.colorScheme.primary.withValues(alpha: 0.22),
                      blurRadius: 14,
                      offset: const Offset(0, 5),
                    ),
                    BoxShadow(
                      color: tokens.scrim.withValues(
                          alpha: tokens.isDark ? 0.4 : 0.12),
                      blurRadius: 8,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    width: 104,
                    height: 104,
                    color: tokens.surfaceVariant,
                    child: coverUrl != null && coverUrl.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: coverUrl,
                            fit: BoxFit.cover,
                            errorWidget: (_, __, ___) => Icon(
                              Icons.album,
                              size: 44,
                              color: theme.colorScheme.primary,
                            ),
                          )
                        : (series?.groupIconName != null
                            ? GroupAvatar(
                                iconName: series!.groupIconName,
                                iconColor: series.groupIconColor,
                                label: series.title,
                                size: 104,
                              )
                            : Icon(
                                Icons.album,
                                size: 44,
                                color: theme.colorScheme.primary,
                              )),
                  ),
                ),
              ),
              const SizedBox(width: 16),

              // Meta info (no speaker chip on track list page)
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      series?.title ?? '',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: tokens.onSurface,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 8),

                    // Track count with music icon
                    Row(
                      children: [
                        Icon(
                          Icons.music_note_rounded,
                          size: 14,
                          color: tokens.onSurfaceMuted,
                        ),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            '$displayTrackCount Tracks',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),

          // Expandable description (2 lines collapsed)
          if (hasDescription) ...[
            const SizedBox(height: 12),
            AnimatedCrossFade(
              duration: const Duration(milliseconds: 200),
              firstChild: Text(
                series.description,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  height: 1.45,
                ),
              ),
              secondChild: Text(
                series.description,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: tokens.onSurfaceMuted,
                  height: 1.5,
                ),
              ),
              crossFadeState: _descExpanded
                  ? CrossFadeState.showSecond
                  : CrossFadeState.showFirst,
            ),
            GestureDetector(
              onTap: () => setState(() => _descExpanded = !_descExpanded),
              child: Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  _descExpanded ? 'Show less' : 'Show more',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.primary,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
          ],

          // Single-line Play All + Download All actions (wraps cleanly at large text scale)
          if (series != null && series.tracks.isNotEmpty) ...[
            const SizedBox(height: 14),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [
                        theme.colorScheme.primary,
                        theme.colorScheme.primary.withValues(alpha: 0.78),
                      ],
                    ),
                    borderRadius: BorderRadius.circular(24),
                    boxShadow: [
                      BoxShadow(
                        color:
                            theme.colorScheme.primary.withValues(alpha: 0.35),
                        blurRadius: 10,
                        offset: const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.transparent,
                      shadowColor: Colors.transparent,
                      minimumSize: const Size(0, 40),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(24),
                      ),
                    ),
                    onPressed: widget.onPlayAll,
                    icon: const Icon(Icons.play_arrow_rounded, size: 18),
                    label: const Text(
                      'Play All',
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                AudioDownloadAllButton(
                  tracks: series.tracks,
                  totalTracks: displayTrackCount,
                  resolveAllTracks: widget.resolveAllTracks,
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

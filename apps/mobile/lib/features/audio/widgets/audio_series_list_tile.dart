import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/audio_series.dart';

/// Clean divider-list row for an [AudioSeries], featuring a 48x48 rounded-square
/// thumbnail, unclipped title, muted metadata subtitle, optional active-playing
/// indicator, and trailing chevron without overlaying text on artwork.
class AudioSeriesListTile extends StatelessWidget {
  final AudioSeries series;
  final VoidCallback onTap;
  final bool preferChannelThumbnail;
  final String? subtitleOverride;
  final bool isActive;

  const AudioSeriesListTile({
    super.key,
    required this.series,
    required this.onTap,
    this.preferChannelThumbnail = false,
    this.subtitleOverride,
    this.isActive = false,
  });

  /// Formats `{count} track` or `{count} tracks`.
  static String formatTrackCount(int count) =>
      '$count ${count == 1 ? 'track' : 'tracks'}';

  String? _resolveImageUrl() {
    final channelThumb = series.channelThumbnail;
    final cover = series.coverUrl;
    if (preferChannelThumbnail) {
      if (channelThumb != null && channelThumb.isNotEmpty) return channelThumb;
      if (cover != null && cover.isNotEmpty) return cover;
    } else {
      if (cover != null && cover.isNotEmpty) return cover;
      if (channelThumb != null && channelThumb.isNotEmpty) return channelThumb;
    }
    return null;
  }

  String _resolveSubtitle() {
    if (subtitleOverride != null) return subtitleOverride!;
    final trackLabel = formatTrackCount(series.trackCount);
    if (series.language.isEmpty) return trackLabel;
    final languageName = LanguageMeta.fromCode(series.language).shortLabel;
    return '$trackLabel · $languageName';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Semantics(
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(
            children: [
              _SeriesThumbnail(
                imageUrl: _resolveImageUrl(),
                groupIconName: series.groupIconName,
                groupIconColor: series.groupIconColor,
                label: series.title,
                tokens: tokens,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      series.title,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: isActive
                            ? theme.colorScheme.primary
                            : tokens.onSurface,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _resolveSubtitle(),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              if (isActive) ...[
                const SizedBox(width: 8),
                Icon(
                  Icons.graphic_eq_rounded,
                  size: 18,
                  color: theme.colorScheme.primary,
                ),
              ],
              const SizedBox(width: 8),
              Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: tokens.onSurfaceMuted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SeriesThumbnail extends StatelessWidget {
  final String? imageUrl;
  final String? groupIconName;
  final String? groupIconColor;
  final String? label;
  final AppTokens tokens;

  const _SeriesThumbnail({
    required this.imageUrl,
    this.groupIconName,
    this.groupIconColor,
    this.label,
    required this.tokens,
  });

  @override
  Widget build(BuildContext context) {
    if (imageUrl == null && groupIconName != null) {
      return GroupAvatar(
        iconName: groupIconName,
        iconColor: groupIconColor,
        label: label,
        size: 48,
      );
    }
    return Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: tokens.surfaceBorder,
          width: 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: imageUrl == null
          ? _buildFallbackIcon(tokens)
          : CachedNetworkImage(
              imageUrl: imageUrl!,
              fit: BoxFit.cover,
              errorWidget: (context, url, error) => _buildFallbackIcon(tokens),
              placeholder: (context, url) => Container(
                color: tokens.surfaceVariant,
              ),
            ),
    );
  }

  Widget _buildFallbackIcon(AppTokens tokens) {
    return Icon(
      Icons.video_library_rounded,
      size: 24,
      color: tokens.onSurfaceMuted.withValues(alpha: 0.6),
    );
  }
}

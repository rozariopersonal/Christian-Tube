import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_library_controller.dart';
import '../models/audio_series.dart';

/// Clean divider-separated list for YouTube Channels, featuring rounded-square
/// channel avatars, bold titles, track counts, and trailing chevrons without
/// overlaying text on channel artwork.
class AudioChannelGrid extends StatelessWidget {
  final AudioLibraryViewState state;
  final VoidCallback onReset;
  final VoidCallback onSubscribe;
  final ValueChanged<AudioSeries> onOpenSeries;
  final ValueChanged<AudioChannelSort>? onChannelSortChanged;

  const AudioChannelGrid({
    super.key,
    required this.state,
    required this.onReset,
    required this.onSubscribe,
    required this.onOpenSeries,
    this.onChannelSortChanged,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    final sorted = state.channelSortedSeries;
    final totalTracks = sorted.fold<int>(0, (sum, s) => sum + s.trackCount);
    final headerTitle = 'YouTube Channels (${sorted.length})';
    final totalLabel =
        '$totalTracks ${totalTracks == 1 ? 'track' : 'tracks'}';

    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  headerTitle,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              if (sorted.isNotEmpty)
                Text(
                  totalLabel,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          if (sorted.isEmpty)
            state.shouldShowSubscribedCta
                ? _buildSubscribeCta(context, theme, tokens)
                : Center(
                    child: Padding(
                      padding: const EdgeInsets.all(40),
                      child: Text(
                        'No channels found.',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ),
                  )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: sorted.length,
              separatorBuilder: (context, index) => Divider(
                height: 1,
                thickness: 1,
                color: tokens.surfaceBorder,
              ),
              itemBuilder: (context, index) {
                final series = sorted[index];
                return _AudioChannelRow(
                  series: series,
                  onTap: () => onOpenSeries(series),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _buildSubscribeCta(
    BuildContext context,
    ThemeData theme,
    AppTokens tokens,
  ) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.person_add_alt_1_rounded,
              size: 48,
              color: tokens.onSurfaceMuted,
            ),
            const SizedBox(height: 12),
            Text(
              'Not following any channels yet',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
                color: tokens.onSurface,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 6),
            Text(
              'Channels you follow will show up here.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: onSubscribe,
              icon: const Icon(Icons.add),
              label: const Text('Follow channels'),
            ),
          ],
        ),
      ),
    );
  }
}

class _AudioChannelRow extends StatelessWidget {
  final AudioSeries series;
  final VoidCallback onTap;

  const _AudioChannelRow({
    required this.series,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    final trackLabel =
        '${series.trackCount} ${series.trackCount == 1 ? 'track' : 'tracks'}';
    final subtitle = series.language.isNotEmpty
        ? '$trackLabel · ${series.language}'
        : trackLabel;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(
          children: [
            _ChannelAvatar(series: series, tokens: tokens),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    series.title,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: tokens.onSurface,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Icon(
              Icons.chevron_right_rounded,
              size: 20,
              color: tokens.onSurfaceMuted,
            ),
          ],
        ),
      ),
    );
  }
}

class _ChannelAvatar extends StatelessWidget {
  final AudioSeries series;
  final AppTokens tokens;

  const _ChannelAvatar({
    required this.series,
    required this.tokens,
  });

  @override
  Widget build(BuildContext context) {
    final avatarUrl =
        (series.channelThumbnail != null && series.channelThumbnail!.isNotEmpty)
            ? series.channelThumbnail
            : (series.coverUrl != null && series.coverUrl!.isNotEmpty
                ? series.coverUrl
                : null);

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
      child: avatarUrl == null
          ? _buildFallbackIcon(tokens)
          : CachedNetworkImage(
              imageUrl: avatarUrl,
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

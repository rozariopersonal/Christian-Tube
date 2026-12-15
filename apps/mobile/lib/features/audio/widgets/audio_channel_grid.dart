import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_library_controller.dart';
import '../models/audio_series.dart';
import 'audio_series_list_section.dart';
import 'audio_series_list_tile.dart';

/// Clean divider-separated list for YouTube Channels, featuring rounded-square
/// channel avatars, bold titles, track counts, and trailing chevrons without
/// overlaying text on channel artwork.
class AudioChannelGrid extends StatelessWidget {
  final AudioLibraryViewState state;
  final VoidCallback onReset;
  final VoidCallback onSubscribe;
  final ValueChanged<AudioSeries> onOpenSeries;
  final ValueChanged<AudioChannelSort>? onChannelSortChanged;
  final String? activeSeriesId;
  final List<AudioSeries>? seriesOverride;
  final bool? showResetOverride;

  const AudioChannelGrid({
    super.key,
    required this.state,
    required this.onReset,
    required this.onSubscribe,
    required this.onOpenSeries,
    this.onChannelSortChanged,
    this.activeSeriesId,
    this.seriesOverride,
    this.showResetOverride,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    final sorted = seriesOverride ?? state.channelSortedSeries;
    final totalTracks = sorted.fold<int>(0, (sum, s) => sum + s.trackCount);
    final showReset = showResetOverride ?? false;

    return MaxWidthBox(
      padding: EdgeInsets.zero,
      child: AudioSeriesListSection(
        title: 'YouTube Channels (${sorted.length})',
        seriesList: sorted,
        onOpenSeries: onOpenSeries,
        preferChannelThumbnail: true,
        activeSeriesId: activeSeriesId,
        onReset: showReset ? onReset : null,
        resetLabel: 'Reset filters',
        totalTracksLabel: AudioSeriesListTile.formatTrackCount(totalTracks),
        emptyMessage: showReset
            ? 'No channels match the selected filters.'
            : 'No channels found.',
        emptyWidget: !showReset &&
                !state.hasChannelSubscriptions &&
                sorted.isEmpty
            ? _buildSubscribeCta(context, theme, tokens)
            : null,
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

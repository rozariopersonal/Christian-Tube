import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_series.dart';
import 'audio_series_list_tile.dart';

/// Divider-separated list section with a responsive header and optional
/// preview cap (`maxItems`), `See All >`, `Reset`, or total-tracks label.
class AudioSeriesListSection extends StatelessWidget {
  final String title;
  final List<AudioSeries> seriesList;
  final ValueChanged<AudioSeries> onOpenSeries;
  final bool preferChannelThumbnail;
  final String? activeSeriesId;
  final String Function(AudioSeries)? subtitleBuilder;
  final int? maxItems;
  final VoidCallback? onSeeAll;
  final VoidCallback? onReset;
  final String resetLabel;
  final String? totalTracksLabel;
  final Widget? emptyWidget;
  final String emptyMessage;

  const AudioSeriesListSection({
    super.key,
    required this.title,
    required this.seriesList,
    required this.onOpenSeries,
    this.preferChannelThumbnail = false,
    this.activeSeriesId,
    this.subtitleBuilder,
    this.maxItems,
    this.onSeeAll,
    this.onReset,
    this.resetLabel = 'Reset',
    this.totalTracksLabel,
    this.emptyWidget,
    this.emptyMessage = 'No audio series found.',
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    final visibleSeries = (maxItems != null && seriesList.length > maxItems!)
        ? seriesList.take(maxItems!).toList()
        : seriesList;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 8),
              _buildTrailingHeaderAction(theme, tokens),
            ],
          ),
          const SizedBox(height: 8),
          if (visibleSeries.isEmpty)
            emptyWidget ??
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          emptyMessage,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                        if (onReset != null) ...[
                          const SizedBox(height: 12),
                          OutlinedButton(
                            onPressed: onReset,
                            child: Text(resetLabel),
                          ),
                        ],
                      ],
                    ),
                  ),
                )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: visibleSeries.length,
              separatorBuilder: (context, index) => Divider(
                height: 1,
                thickness: 1,
                color: tokens.surfaceBorder,
              ),
              itemBuilder: (context, index) {
                final series = visibleSeries[index];
                return AudioSeriesListTile(
                  series: series,
                  preferChannelThumbnail: preferChannelThumbnail,
                  isActive: activeSeriesId != null &&
                      activeSeriesId == series.id,
                  subtitleOverride: subtitleBuilder?.call(series),
                  onTap: () => onOpenSeries(series),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _buildTrailingHeaderAction(ThemeData theme, AppTokens tokens) {
    if (onReset != null) {
      return InkWell(
        onTap: onReset,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
          decoration: BoxDecoration(
            border: Border.all(
              color: theme.colorScheme.primary.withValues(alpha: 0.5),
            ),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            resetLabel,
            style: theme.textTheme.labelSmall?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      );
    }

    if (onSeeAll != null) {
      return InkWell(
        onTap: onSeeAll,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
          decoration: BoxDecoration(
            color: theme.colorScheme.primary.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'See All',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: theme.colorScheme.primary,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(width: 2),
              Icon(
                Icons.chevron_right_rounded,
                size: 14,
                color: theme.colorScheme.primary,
              ),
            ],
          ),
        ),
      );
    }

    if (totalTracksLabel != null && seriesList.isNotEmpty) {
      return Text(
        totalTracksLabel!,
        style: theme.textTheme.bodySmall?.copyWith(
          color: tokens.onSurfaceMuted,
        ),
      );
    }

    return const SizedBox.shrink();
  }
}

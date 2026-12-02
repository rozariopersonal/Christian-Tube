import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../books/models/book_language_meta.dart';
import '../controllers/audio_library_controller.dart';
import '../models/audio_series.dart';
import 'audio_series_card.dart';

/// Grid for YouTube Channels using the square scrim [AudioSeriesCard] style
/// with each channel's thumbnail artwork.
class AudioChannelGrid extends StatelessWidget {
  final AudioLibraryViewState state;
  final VoidCallback onReset;
  final VoidCallback onSubscribe;
  final ValueChanged<AudioSeries> onOpenSeries;
  final ValueChanged<AudioChannelSort> onChannelSortChanged;

  const AudioChannelGrid({
    super.key,
    required this.state,
    required this.onReset,
    required this.onSubscribe,
    required this.onOpenSeries,
    required this.onChannelSortChanged,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);

    final sorted = state.channelSortedSeries;
    final isAllLang = state.isAllLanguagesSelected;
    final String langSuffix;
    if (isAllLang) {
      langSuffix = '';
    } else if (state.selectedLanguages.length == 1) {
      final meta = BookLanguageMeta.fromCode(state.selectedLanguages.first);
      langSuffix = ' • ${meta.englishName}';
    } else {
      langSuffix = ' • ${state.selectedLanguages.length} Languages';
    }

    final headerTitle =
        'YouTube Channels (${state.filteredSeries.length}$langSuffix)';
    final showReset = state.selectedCategory != 'All' || !isAllLang;

    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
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
              if (showReset)
                TextButton(
                  onPressed: onReset,
                  child: const Text('Reset'),
                ),
              PopupMenuButton<AudioChannelSort>(
                initialValue: state.channelSort,
                tooltip: 'Sort channels',
                icon: Icon(Icons.sort, color: tokens.onSurfaceMuted),
                onSelected: onChannelSortChanged,
                itemBuilder: (context) => const [
                  PopupMenuItem(
                    value: AudioChannelSort.mostTracks,
                    child: Text('Most tracks'),
                  ),
                  PopupMenuItem(
                    value: AudioChannelSort.newest,
                    child: Text('Newest first'),
                  ),
                  PopupMenuItem(
                    value: AudioChannelSort.name,
                    child: Text('A–Z'),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (sorted.isEmpty)
            state.shouldShowSubscribedCta
                ? _buildSubscribeCta(context, theme, tokens)
                : Center(
                    child: Padding(
                      padding: const EdgeInsets.all(40),
                      child: Text(
                        'No channels found for the selected filter.',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ),
                  )
          else
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: sorted.length,
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 180,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: 1.0,
              ),
              itemBuilder: (context, index) {
                final series = sorted[index];
                return AudioSeriesCard(
                  series: series,
                  preferChannelThumbnail: true,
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

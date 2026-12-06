import 'package:flutter/material.dart';

import '../../books/models/book_language_meta.dart';
import '../controllers/audio_library_controller.dart';
import '../models/audio_series.dart';
import 'audio_series_list_section.dart';
import 'audio_series_list_tile.dart';

/// Filtered series list for the selected category/language in the Audio
/// Library, using the unified YouTube-style divider-separated row layout.
class AudioSeriesGrid extends StatelessWidget {
  final AudioLibraryViewState state;
  final VoidCallback onReset;
  final ValueChanged<AudioSeries> onOpenSeries;
  final String? activeSeriesId;

  const AudioSeriesGrid({
    super.key,
    required this.state,
    required this.onReset,
    required this.onOpenSeries,
    this.activeSeriesId,
  });

  @override
  Widget build(BuildContext context) {
    final filtered = state.filteredSeries;
    final isAllLang = state.isAllLanguagesSelected;
    final String langSuffix;
    if (isAllLang) {
      langSuffix = '';
    } else if (state.selectedLanguages.length == 1) {
      final meta = BookLanguageMeta.fromCode(state.selectedLanguages.first);
      langSuffix = ' · ${meta.englishName}';
    } else {
      langSuffix = ' · ${state.selectedLanguages.length} Languages';
    }

    final baseTitle = state.selectedFormat == AudioFormat.songs
        ? 'Song Collections'
        : (state.selectedCategory == 'All'
            ? 'All Series'
            : state.selectedCategory);

    final headerTitle = '$baseTitle (${filtered.length}$langSuffix)';
    final showReset = state.selectedCategory != 'All' || !isAllLang;
    final totalTracks = filtered.fold<int>(0, (sum, s) => sum + s.trackCount);

    return AudioSeriesListSection(
      title: headerTitle,
      seriesList: filtered,
      onOpenSeries: onOpenSeries,
      activeSeriesId: activeSeriesId,
      onReset: showReset ? onReset : null,
      totalTracksLabel: AudioSeriesListTile.formatTrackCount(totalTracks),
      emptyMessage: 'No series found for the selected filter.',
    );
  }
}

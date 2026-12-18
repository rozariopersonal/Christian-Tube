import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../models/video_search_models.dart';

/// Each source is independent. A blank selection searches all sources.
class SearchFilterBar extends StatelessWidget {
  const SearchFilterBar({
    super.key,
    required this.videosSelected,
    required this.shortsSelected,
    required this.momentsSelected,
    required this.onToggleVideos,
    required this.onToggleShorts,
    required this.onToggleMoments,
    required this.selectedSort,
    this.onSelectSort,
  });

  final bool videosSelected;
  final bool shortsSelected;
  final bool momentsSelected;
  final VoidCallback onToggleVideos;
  final VoidCallback onToggleShorts;
  final VoidCallback onToggleMoments;
  final VideoSearchSort selectedSort;
  final ValueChanged<VideoSearchSort>? onSelectSort;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 2, 12, 4),
    child: Semantics(
      container: true,
      label: 'Search sources',
      explicitChildNodes: true,
      child: Wrap(
        spacing: 8,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          AppChoiceChip(label: 'Videos', selected: videosSelected, onSelected: (_) => onToggleVideos()),
          AppChoiceChip(label: 'Shorts', selected: shortsSelected, onSelected: (_) => onToggleShorts()),
          AppChoiceChip(label: 'Moments', selected: momentsSelected, onSelected: (_) => onToggleMoments()),
          if (onSelectSort != null)
            PopupMenuButton<VideoSearchSort>(
              initialValue: selectedSort,
              tooltip: 'Sort video and short results',
              onSelected: onSelectSort,
              icon: const Icon(Icons.sort_rounded),
              itemBuilder: (context) => [
                for (final sort in VideoSearchSort.values)
                  PopupMenuItem<VideoSearchSort>(
                    value: sort,
                    child: Row(
                      children: [
                        Expanded(child: Text(sort.label)),
                        if (sort == selectedSort)
                          Icon(Icons.check_rounded, size: 16, color: context.accent),
                      ],
                    ),
                  ),
              ],
            ),
        ],
      ),
    ),
  );
}

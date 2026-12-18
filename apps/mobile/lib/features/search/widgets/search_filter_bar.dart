import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/dimens.dart';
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

  Widget _source(
    BuildContext context, String label, bool selected, VoidCallback onTap,
  ) {
    final tokens = context.tokens;
    final scheme = Theme.of(context).colorScheme;
    return FilterChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
      showCheckmark: true,
      checkmarkColor: scheme.primary,
      labelStyle: Theme.of(context).textTheme.bodyMedium?.copyWith(
        fontWeight: FontWeight.w600,
        color: selected ? scheme.primary : tokens.onSurface,
      ),
      selectedColor: scheme.primaryContainer.withValues(alpha: .5),
      backgroundColor: tokens.surfaceVariant,
      side: BorderSide(color: selected ? scheme.primary : tokens.surfaceBorder),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppDimens.radiusPill),
      ),
      materialTapTargetSize: MaterialTapTargetSize.padded,
    );
  }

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
          _source(context, 'Videos', videosSelected, onToggleVideos),
          _source(context, 'Shorts', shortsSelected, onToggleShorts),
          _source(context, 'Moments', momentsSelected, onToggleMoments),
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

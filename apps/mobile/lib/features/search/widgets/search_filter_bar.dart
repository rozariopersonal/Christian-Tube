import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/video_search_models.dart';
import 'search_chip_button.dart';

/// Horizontal scrollable filter (`All`, `Videos`, `Shorts`) + sort chip bar.
class SearchFilterBar extends StatelessWidget {
  final VideoSearchFilter selectedFilter;
  final VideoSearchSort selectedSort;
  final ValueChanged<VideoSearchFilter> onSelectFilter;
  final ValueChanged<VideoSearchSort> onSelectSort;

  /// Whether sermon-moment mode is active (hides sort, selects `Moments`).
  final bool momentsSelected;
  final VoidCallback? onToggleMoments;

  const SearchFilterBar({
    super.key,
    required this.selectedFilter,
    required this.selectedSort,
    required this.onSelectFilter,
    required this.onSelectSort,
    this.momentsSelected = false,
    this.onToggleMoments,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return Container(
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: tokens.surfaceBorder, width: 1),
        ),
      ),
      child: MaxWidthBox(
        heightFactor: 1.0,
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final filter in VideoSearchFilter.values) ...[
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: filter.label,
                  selected: !momentsSelected && selectedFilter == filter,
                  onTap: () => onSelectFilter(filter),
                ),
                const SizedBox(width: 8),
              ],
              if (onToggleMoments != null) ...[
                SearchChipButton(
                  useOnboardingStyle: true,
                  label: 'Moments',
                  icon: Icons.graphic_eq_rounded,
                  selected: momentsSelected,
                  accentSelected: true,
                  onTap: onToggleMoments,
                ),
                const SizedBox(width: 8),
              ],
              if (!momentsSelected)
                PopupMenuButton<VideoSearchSort>(
                  initialValue: selectedSort,
                  tooltip: 'Sort results',
                  onSelected: onSelectSort,
                  itemBuilder: (context) => [
                    for (final sort in VideoSearchSort.values)
                      PopupMenuItem<VideoSearchSort>(
                        value: sort,
                        child: Row(
                          children: [
                            Expanded(child: Text(sort.label)),
                            if (sort == selectedSort)
                              Icon(
                                Icons.check_rounded,
                                size: 16,
                                color: context.accent,
                              ),
                          ],
                        ),
                      ),
                  ],
                  child: SearchChipButton(
                    useOnboardingStyle: true,
                    label: selectedSort.label,
                    icon: Icons.sort_rounded,
                    outlined: true,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

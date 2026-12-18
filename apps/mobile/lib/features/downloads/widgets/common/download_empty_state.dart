import 'package:flutter/material.dart';

import '../../../../shared/ui/app_feedback_state.dart';

/// Reusable empty state card for search and filter results in Downloads tabs.
class DownloadEmptyState extends StatelessWidget {
  final String title;
  final String subtitle;
  final VoidCallback? onResetFilters;
  final String resetLabel;
  final IconData icon;

  const DownloadEmptyState({
    super.key,
    this.title = 'No items found',
    this.subtitle = 'Try adjusting your search query or filter.',
    this.onResetFilters,
    this.resetLabel = 'Show All',
    this.icon = Icons.search_off_rounded,
  });

  @override
  Widget build(BuildContext context) => AppFeedbackState(
    icon: icon,
    title: title,
    description: subtitle,
    action: onResetFilters == null
        ? null
        : OutlinedButton(onPressed: onResetFilters, child: Text(resetLabel)),
  );
}

import 'package:flutter/material.dart';

import '../../../shared/ui/app_feedback_state.dart';

import '../models/video_search_models.dart';
import 'search_chip_button.dart';

/// Context-aware no-results view with `Try All` (when filtered) and `Clear search`.
class SearchNoResultsState extends StatelessWidget {
  final String query;
  final VideoSearchFilter activeFilter;
  final VoidCallback onTryAll;
  final VoidCallback onClear;

  const SearchNoResultsState({
    super.key,
    required this.query,
    required this.activeFilter,
    required this.onTryAll,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    final showTryAll = activeFilter != VideoSearchFilter.all;
    return AppFeedbackState(
      icon: Icons.search_off_rounded,
      title: 'No results for "$query"',
      description: 'Try different keywords or broaden your filter.',
      action: Wrap(
        alignment: WrapAlignment.center,
        spacing: 8,
        runSpacing: 8,
        children: [
          if (showTryAll)
            SearchChipButton(
              useOnboardingStyle: true,
              label: 'Try All',
              selected: true,
              onTap: onTryAll,
            ),
          SearchChipButton(
            useOnboardingStyle: true,
            label: 'Clear search',
            outlined: true,
            onTap: onClear,
          ),
        ],
      ),
    );
  }
}

/// Full-screen error state with a chip-styled Retry action.
class SearchErrorState extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const SearchErrorState({
    super.key,
    required this.message,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) => AppFeedbackState(
    kind: AppFeedbackKind.error,
    title: message,
    action: AppFeedbackRetry(onPressed: onRetry),
  );
}

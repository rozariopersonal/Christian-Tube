import 'package:flutter/material.dart';

import '../controllers/moment_search_controller.dart';
import 'moment_results_view.dart';
import 'moment_states.dart';

/// Renders the body for the current [MomentSearchState] (non-idle states).
class MomentSearchBody extends StatelessWidget {
  final MomentSearchState state;
  final ValueChanged<int> onPlay;
  final VoidCallback onRetry;
  final VoidCallback onSearchVideos;

  const MomentSearchBody({
    super.key,
    required this.state,
    required this.onPlay,
    required this.onRetry,
    required this.onSearchVideos,
  });

  @override
  Widget build(BuildContext context) => switch (state.status) {
        MomentSearchStatus.loading => const MomentShimmer(),
        MomentSearchStatus.error => MomentErrorState(onRetry: onRetry),
        MomentSearchStatus.empty =>
          MomentEmptyState(onSearchVideos: onSearchVideos),
        MomentSearchStatus.results => MomentResultsView(
            query: state.query,
            moments: state.moments,
            summary: state.summary,
            onPlay: onPlay,
          ),
        MomentSearchStatus.idle => const SizedBox.shrink(),
      };
}

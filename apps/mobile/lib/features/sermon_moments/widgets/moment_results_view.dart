import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/services/ai_search_launcher.dart';
import '../../../core/theme/app_tokens.dart';
import '../services/moment_prompt_sources.dart';
import '../services/moment_ranker.dart';
import 'moment_result_card.dart';

typedef MomentSummaryLauncher = Future<void> Function(
  BuildContext context, {
  required String userQuery,
  required List<MomentPromptSource> moments,
});

/// Summary line + responsive list/grid of ranked moments.
class MomentResultsView extends StatelessWidget {
  final String query;
  final List<RankedMoment> moments;
  final MomentSummary summary;
  final ValueChanged<int> onPlay;
  final ValueChanged<RankedMoment>? onResultClick;
  final MomentSummaryLauncher launchSummary;

  const MomentResultsView({
    super.key,
    required this.query,
    required this.moments,
    required this.summary,
    required this.onPlay,
    this.onResultClick,
    this.launchSummary = AiSearchLauncher.launchMomentsSummary,
  });

  static const double minTileWidth = 340;

  static String summaryText(MomentSummary s) =>
      '${s.momentCount} ${s.momentCount == 1 ? 'moment' : 'moments'} · '
      '${s.videoCount} ${s.videoCount == 1 ? 'sermon' : 'sermons'} · '
      'ranked by relevance';

  static void share(RankedMoment r) {
    final m = r.moment;
    Share.share(
      '${m.title} (${m.timestamp})\n'
      'https://www.youtube.com/watch?v=${m.videoId}&t=${m.startSeconds}s',
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: LayoutBuilder(
        builder: (context, constraints) => CustomScrollView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          slivers: [
            ...buildResultSlivers(context, constraints.maxWidth),
            const SliverPadding(padding: EdgeInsets.only(bottom: 28)),
          ],
        ),
      ),
    );
  }

  /// Embeds the same cards in a mixed search without nesting scroll views.
  List<Widget> buildResultSlivers(
    BuildContext context,
    double width, {
    bool searchPresentation = false,
    double horizontalPadding = 0,
  }) {
    final tokens = context.tokens;
    final sources = momentPromptSources(moments);
    final cols = math.max(1, (width / minTileWidth).floor());
    final rows = (moments.length / cols).ceil();
    final label = Text(
      searchPresentation
          ? '${summary.momentCount} ${summary.momentCount == 1 ? 'moment' : 'moments'} for “$query”'
          : summaryText(summary),
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: Theme.of(context).textTheme.bodySmall?.copyWith(
        color: tokens.onSurfaceMuted,
        fontWeight: FontWeight.w600,
      ),
    );
    final ask = sources.isEmpty ? null : _MomentsAskAiPill(
      label: searchPresentation ? 'Ask AI about these moments' : 'Ask AI',
      onTap: () => launchSummary(context, userQuery: query, moments: sources),
    );
    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.fromLTRB(4 + horizontalPadding, 14, 4 + horizontalPadding, 6),
          child: searchPresentation
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [label, if (ask != null) ...[const SizedBox(height: 8), SizedBox(width: double.infinity, child: ask)]],
                )
              : Row(
                  children: [
                    Expanded(child: label),
                    if (ask != null) ...[const SizedBox(width: 8), ask],
                  ],
                ),
        ),
      ),
      SliverList(
        delegate: SliverChildBuilderDelegate(
          (context, row) => Padding(
            padding: EdgeInsets.symmetric(horizontal: horizontalPadding),
            child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var col = 0; col < cols; col++) ...[
                  if (col > 0) const SizedBox(width: 12),
                  Expanded(
                    child: row * cols + col < moments.length
                        ? _card(row * cols + col, compactSearch: searchPresentation)
                        : const SizedBox.shrink(),
                  ),
                ],
              ],
            ),
          )),
          childCount: rows,
        ),
      ),
    ];
  }

  Widget _card(int i, {required bool compactSearch}) => MomentResultCard(
        compactSearch: compactSearch,
        ranked: moments[i],
        query: query,
        onPlay: () {
          onResultClick?.call(moments[i]);
          onPlay(i);
        },
        onShare: () => share(moments[i]),
      );
}

class _MomentsAskAiPill extends StatelessWidget {
  final VoidCallback onTap;
  final String label;

  const _MomentsAskAiPill({required this.onTap, required this.label});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final expanded = label != 'Ask AI';
    final title = Text(
      label,
      style: TextStyle(
        fontSize: expanded ? 14 : 12,
        fontWeight: FontWeight.w600,
        color: cs.primary,
      ),
    );
    return Material(
      color: cs.primaryContainer.withValues(alpha: 0.45),
      borderRadius: BorderRadius.circular(expanded ? 12 : 20),
      child: InkWell(
        borderRadius: BorderRadius.circular(expanded ? 12 : 20),
        onTap: onTap,
        child: Container(
          constraints: BoxConstraints(minHeight: expanded ? 48 : 0),
          padding: EdgeInsets.symmetric(horizontal: 12, vertical: expanded ? 8 : 7),
          child: Row(
            mainAxisSize: expanded ? MainAxisSize.max : MainAxisSize.min,
            children: [
              Icon(Icons.auto_awesome, size: 16, color: cs.primary),
              const SizedBox(width: 8),
              if (expanded) Expanded(child: title) else title,
              if (expanded) Icon(Icons.chevron_right, size: 20, color: cs.primary),
            ],
          ),
        ),
      ),
    );
  }
}

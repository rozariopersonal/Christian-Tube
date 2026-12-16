import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/services/ai_search_launcher.dart';
import '../../../core/theme/app_tokens.dart';
import '../services/moment_prompt_sources.dart';
import '../services/moment_ranker.dart';
import 'moment_result_card.dart';

enum _CaptionSourcesState { checking, ready, empty, unavailable }

typedef MomentSummaryLauncher = Future<void> Function(
  BuildContext context, {
  required String userQuery,
  required List<MomentPromptSource> moments,
});

/// Summary line + responsive list/grid of ranked moments.
class MomentResultsView extends StatefulWidget {
  final String query;
  final List<RankedMoment> moments;
  final MomentSummary summary;
  final ValueChanged<int> onPlay;
  final ValueChanged<RankedMoment>? onResultClick;
  final MomentPromptSourceLookup lookupSources;
  final MomentSummaryLauncher launchSummary;

  const MomentResultsView({
    super.key,
    required this.query,
    required this.moments,
    required this.summary,
    required this.onPlay,
    this.onResultClick,
    this.lookupSources = fetchCaptionedMomentSources,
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
  State<MomentResultsView> createState() => _MomentResultsViewState();
}

class _MomentResultsViewState extends State<MomentResultsView> {
  var _generation = 0;
  var _captionState = _CaptionSourcesState.checking;
  List<MomentPromptSource> _sources = const [];

  @override
  void initState() {
    super.initState();
    unawaited(_loadSources());
  }

  @override
  void didUpdateWidget(covariant MomentResultsView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.query != widget.query || oldWidget.moments != widget.moments) {
      unawaited(_loadSources());
    }
  }

  Future<void> _loadSources() async {
    final generation = ++_generation;
    _captionState = _CaptionSourcesState.checking;
    _sources = const [];
    try {
      final sources = await widget.lookupSources(widget.moments);
      if (!mounted || generation != _generation) return;
      setState(() {
        _sources = sources;
        _captionState = sources.isEmpty
            ? _CaptionSourcesState.empty
            : _CaptionSourcesState.ready;
      });
    } catch (_) {
      if (!mounted || generation != _generation) return;
      setState(() => _captionState = _CaptionSourcesState.unavailable);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final moments = widget.moments;
    return MaxWidthBox(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: LayoutBuilder(
        builder: (context, c) {
          // Equal-height rows; columns derived from the min tile width so the
          // variable-height quote text can never overflow a fixed extent.
          final cols = math.max(
            1,
            (c.maxWidth / MomentResultsView.minTileWidth).floor(),
          );
          final rows = (moments.length / cols).ceil();
          return CustomScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(4, 14, 4, 6),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              MomentResultsView.summaryText(widget.summary),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(
                                    color: tokens.onSurfaceMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                            ),
                          ),
                          if (_captionState == _CaptionSourcesState.ready) ...[
                            const SizedBox(width: 8),
                            _MomentsAskAiPill(
                              onTap: () => widget.launchSummary(
                                context,
                                userQuery: widget.query,
                                moments: _sources,
                              ),
                            ),
                          ],
                        ],
                      ),
                      Semantics(
                        liveRegion: true,
                        child: switch (_captionState) {
                          _CaptionSourcesState.checking =>
                            const Text('Checking captions for Ask AI…'),
                          _CaptionSourcesState.empty =>
                            const Text('No captioned matches for Ask AI.'),
                          _CaptionSourcesState.unavailable =>
                            const Text('Could not check captions for Ask AI.'),
                          _CaptionSourcesState.ready => const SizedBox.shrink(),
                        },
                      ),
                    ],
                  ),
                ),
              ),
              SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, row) => IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (var col = 0; col < cols; col++) ...[
                          if (col > 0) const SizedBox(width: 12),
                          Expanded(
                            child: row * cols + col < moments.length
                                ? _card(row * cols + col)
                                : const SizedBox.shrink(),
                          ),
                        ],
                      ],
                    ),
                  ),
                  childCount: rows,
                ),
              ),
              const SliverPadding(padding: EdgeInsets.only(bottom: 28)),
            ],
          );
        },
      ),
    );
  }

  Widget _card(int i) => MomentResultCard(
        ranked: widget.moments[i],
        query: widget.query,
        onPlay: () {
          widget.onResultClick?.call(widget.moments[i]);
          widget.onPlay(i);
        },
        onShare: () => MomentResultsView.share(widget.moments[i]),
      );
}

class _MomentsAskAiPill extends StatelessWidget {
  final VoidCallback onTap;

  const _MomentsAskAiPill({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Material(
      color: cs.primaryContainer.withValues(alpha: 0.45),
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.auto_awesome, size: 16, color: cs.primary),
              const SizedBox(width: 5),
              Text(
                'Ask AI',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: cs.primary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

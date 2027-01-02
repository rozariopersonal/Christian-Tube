import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import '../../../core/analytics/analytics_service.dart';
import '../models/sermon_rag_models.dart';
import '../services/moment_ranker.dart';
import '../services/sermon_rag_service.dart';

enum MomentSearchStatus { idle, loading, results, empty, error }

@immutable
class MomentSearchState {
  final MomentSearchStatus status;
  final String query;
  final List<RankedMoment> moments;
  final MomentSummary summary;

  const MomentSearchState({
    this.status = MomentSearchStatus.idle,
    this.query = '',
    this.moments = const [],
    this.summary = const MomentSummary(0, 0),
  });
}

typedef MomentSearcher = Future<List<SermonMoment>> Function(String query);

/// Runs semantic moment search and ranks the results.
class MomentSearchController extends ChangeNotifier {
  static const Duration _reformulationWindow = Duration(seconds: 30);

  final MomentSearcher? _searcher;
  final MomentRanker _ranker;
  final AnalyticsService _analytics;
  final DateTime Function() _clock;
  SermonRagService? _service;
  int _seq = 0;
  bool _disposed = false;
  DateTime? _lastSearchCompletedAt;
  bool _clickedSinceLastSearch = false;
  bool _lastIsReformulation = false;

  MomentSearchController({
    MomentSearcher? searcher,
    MomentRanker ranker = const MomentRanker(),
    SermonRagService? service,
    AnalyticsService? analyticsService,
    DateTime Function()? clock,
  })  : _searcher = searcher,
        _ranker = ranker,
        _service = service,
        _analytics = analyticsService ?? AnalyticsService.instance,
        _clock = clock ?? DateTime.now;

  MomentSearchState _state = const MomentSearchState();
  MomentSearchState get state => _state;

  @visibleForTesting
  bool get lastIsReformulation => _lastIsReformulation;

  Future<({List<SermonMoment> moments, String? expandedQuery, bool reranked})>
      _run(
    String q, {
    required bool isReformulation,
  }) async {
    final custom = _searcher;
    if (custom != null) {
      return (moments: await custom(q), expandedQuery: null, reranked: false);
    }
    _service ??= SermonRagService(analyticsService: _analytics);
    final res = await _service!.searchMomentsWithExpansion(
      q,
      topK: 50,
      isReformulation: isReformulation,
    );
    return (
      moments: res.moments,
      expandedQuery: res.expandedQuery,
      reranked: res.reranked,
    );
  }

  void _emit(MomentSearchState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  Future<void> search(String raw) async {
    final q = raw.trim();
    if (q.isEmpty) return;
    final now = _clock();
    final isReformulation = _lastSearchCompletedAt != null &&
        !_clickedSinceLastSearch &&
        !now.isBefore(_lastSearchCompletedAt!) &&
        now.difference(_lastSearchCompletedAt!) <= _reformulationWindow;
    _lastIsReformulation = isReformulation;

    final id = ++_seq;
    _emit(MomentSearchState(status: MomentSearchStatus.loading, query: q));
    try {
      final res = await _run(q, isReformulation: isReformulation);
      final ranked = _ranker.rank(
        res.moments,
        query: q,
        expandedQuery: res.expandedQuery,
        reranked: res.reranked,
      );
      if (id != _seq) return;
      _lastSearchCompletedAt = _clock();
      _clickedSinceLastSearch = false;
      _emit(MomentSearchState(
        status: ranked.isEmpty
            ? MomentSearchStatus.empty
            : MomentSearchStatus.results,
        query: q,
        moments: ranked,
        summary: MomentRanker.summarize(ranked),
      ));
    } catch (_) {
      if (id != _seq) return;
      _emit(MomentSearchState(status: MomentSearchStatus.error, query: q));
    }
  }

  /// Tracks a click on a ranked moment result and resets the reformulation flag.
  void trackResultClick({
    required int rank,
    required double score,
    required String videoId,
  }) {
    _clickedSinceLastSearch = true;
    final completedAt = _lastSearchCompletedAt;
    final latencySinceSearchMs = completedAt != null
        ? math.max(0, _clock().difference(completedAt).inMilliseconds)
        : 0;
    try {
      _analytics.trackFeatureAction(
        'sermon_rag',
        'vector_result_clicked',
        metadata: <String, dynamic>{
          'source': 'sermon_moments',
          'rank': rank,
          'score': score,
          'videoId': videoId,
          'latencySinceSearchMs': latencySinceSearchMs,
        },
      );
    } catch (_) {
      // Telemetry failures must never disrupt playback navigation.
    }
  }

  Future<void> retry() => search(_state.query);

  void clear() {
    _seq++;
    _emit(const MomentSearchState());
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

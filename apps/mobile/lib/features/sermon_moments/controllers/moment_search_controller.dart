import 'package:flutter/foundation.dart';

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
  final MomentSearcher? _searcher;
  final MomentRanker _ranker;
  SermonRagService? _service;
  int _seq = 0;
  bool _disposed = false;

  MomentSearchController({
    MomentSearcher? searcher,
    MomentRanker ranker = const MomentRanker(),
  })  : _searcher = searcher,
        _ranker = ranker;

  MomentSearchState _state = const MomentSearchState();
  MomentSearchState get state => _state;

  Future<List<SermonMoment>> _run(String q) {
    final custom = _searcher;
    if (custom != null) return custom(q);
    _service ??= SermonRagService();
    return _service!.searchMoments(q, topK: 50);
  }

  void _emit(MomentSearchState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  Future<void> search(String raw) async {
    final q = raw.trim();
    if (q.isEmpty) return;
    final id = ++_seq;
    _emit(MomentSearchState(status: MomentSearchStatus.loading, query: q));
    try {
      final ranked = _ranker.rank(await _run(q), query: q);
      if (id != _seq) return;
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

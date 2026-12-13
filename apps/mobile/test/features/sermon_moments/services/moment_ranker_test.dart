import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_moments/services/moment_ranker.dart';

SermonMoment m(String id, String v, int s, int e, double sc) => SermonMoment(
    chunkId: id, videoId: v, title: 't', channelName: 'c', quote: 'q',
    startSeconds: s, endSeconds: e, score: sc);

void main() {
  const ranker = MomentRanker(minScore: 0.3);
  test('empty and below min dropped', () {
    expect(ranker.rank([]), isEmpty);
    expect(ranker.rank([m('a', 'v', 0, 10, 0.1)]), isEmpty);
  });
  test('sorts, tiers, relevance', () {
    final r = ranker.rank([
      m('a', 'v1', 0, 10, 0.5),
      m('b', 'v2', 0, 10, 1.0),
      m('c', 'v3', 0, 10, 0.95),
      m('d', 'v4', 0, 10, 0.8),
    ]);
    expect(r.map((e) => e.moment.chunkId), ['b', 'c', 'd', 'a']);
    expect(r.map((e) => e.rank), [1, 2, 3, 4]);
    expect(r.map((e) => e.tier), [MomentTier.best, MomentTier.best,
      MomentTier.strong, MomentTier.related]);
    expect(r[3].relevance, closeTo(0.5, 1e-9));
  });
  test('merges adjacent same-video keeping best', () {
    final r = ranker.rank([
      m('a', 'v', 0, 30, 0.6),
      m('b', 'v', 40, 60, 0.9),
      m('c', 'v', 100, 120, 0.5),
      m('d', 'w', 0, 30, 0.4),
    ]);
    expect(r.map((e) => e.moment.chunkId), ['b', 'c', 'd']);
  });
  test('caps 3 per video and summarizes', () {
    final r = ranker.rank([
      for (var i = 0; i < 5; i++) m('x$i', 'v', i * 100, i * 100 + 10, 0.9 - i * .01),
      m('y', 'w', 0, 5, 0.5),
    ]);
    expect(r.where((e) => e.moment.videoId == 'v').length, 3);
    final s = MomentRanker.summarize(r);
    expect(s.momentCount, 4);
    expect(s.videoCount, 2);
  });
  test('default ranker handles Upstash RRF scores and trims weak tail', () {
    const rrfRanker = MomentRanker();
    final r = rrfRanker.rank([
      m('top', 'v1', 0, 10, 0.032),
      m('mid', 'v2', 0, 10, 0.029),
      m('ok', 'v3', 0, 10, 0.015),
      m('weak', 'v4', 0, 10, 0.010),
      m('zero', 'v5', 0, 10, 0.0),
    ]);
    expect(r.map((e) => e.moment.chunkId), ['top', 'mid', 'ok']);
    expect(r.first.tier, MomentTier.best);
  });
}

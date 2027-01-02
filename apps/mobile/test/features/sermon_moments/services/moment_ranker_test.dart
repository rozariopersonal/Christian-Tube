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
  test('caps 2 per video by default and allows custom cap', () {
    final input = [
      for (var i = 0; i < 5; i++)
        m('x$i', 'v', i * 100, i * 100 + 10, 0.9 - i * .01),
      m('y', 'w', 0, 5, 0.5),
    ];
    final r2 = ranker.rank(input);
    expect(r2.where((e) => e.moment.videoId == 'v').length, 2);
    final s = MomentRanker.summarize(r2);
    expect(s.momentCount, 3);
    expect(s.videoCount, 2);

    const r3Ranker = MomentRanker(minScore: 0.3, maxPerVideo: 3);
    expect(r3Ranker.rank(input).where((e) => e.moment.videoId == 'v').length, 3);
  });
  test('default ranker handles Upstash RRF scores and trims weak tail', () {
    const rrfRanker = MomentRanker();
    final r = rrfRanker.rank([
      m('top', 'v1', 0, 10, 0.032),
      m('mid', 'v2', 0, 10, 0.029),
      m('ok', 'v3', 0, 10, 0.015),
      m('weak', 'v4', 0, 10, 0.007),
      m('zero', 'v5', 0, 10, 0.0),
    ]);
    expect(r.map((e) => e.moment.chunkId), ['top', 'mid', 'ok']);
    expect(r.first.tier, MomentTier.best);
  });
  test('boosts exact phrase matches and drops low-score nonsense hits', () {
    const rrfRanker = MomentRanker();
    const exact = SermonMoment(
      chunkId: 'exact',
      videoId: 'v1',
      title: 'Sermon on the Mount',
      channelName: 'c',
      quote: 'Jesus taught on the mountain.',
      startSeconds: 0,
      endSeconds: 10,
      score: 0.028,
    );
    const generic = SermonMoment(
      chunkId: 'generic',
      videoId: 'v2',
      title: 'General Teaching',
      channelName: 'c',
      quote: 'We should pray every day.',
      startSeconds: 0,
      endSeconds: 10,
      score: 0.031,
    );
    const nonsense = SermonMoment(
      chunkId: 'noise',
      videoId: 'v3',
      title: 'Unrelated',
      channelName: 'c',
      quote: 'Something else entirely.',
      startSeconds: 0,
      endSeconds: 10,
      score: 0.009,
    );

    final ranked = rrfRanker.rank(
      [generic, exact, nonsense],
      query: 'sermon on the mount',
    );
    expect(ranked.map((e) => e.moment.chunkId), ['exact', 'generic']);
    expect(
      rrfRanker.rank([nonsense], query: 'xyzqwerty'),
      isEmpty,
    );
  });

  group('reranked mode', () {
    const rrfRanker = MomentRanker();
    test('preserves server order and tiers by position', () {
      final r = rrfRanker.rank([
        m('c', 'v3', 0, 10, 0.020),
        m('a', 'v1', 0, 10, 0.032),
        m('d', 'v4', 0, 10, 0.018),
        m('b', 'v2', 0, 10, 0.030),
      ], query: 'unrelated words', reranked: true);
      expect(r.map((e) => e.moment.chunkId), ['c', 'a', 'd', 'b']);
      expect(r.map((e) => e.tier), [MomentTier.best, MomentTier.strong,
        MomentTier.strong, MomentTier.related]);
      expect(r.first.relevance, 1.0);
      expect(r.last.relevance, closeTo(0.25, 1e-9));
    });
    test('still merges overlaps, caps per video, drops weak tail', () {
      final r = rrfRanker.rank([
        m('a', 'v', 0, 30, 0.02),
        m('b', 'v', 40, 60, 0.03),
        m('c', 'v', 200, 220, 0.03),
        m('d', 'v', 400, 420, 0.03),
        m('e', 'w', 0, 10, 0.005),
        m('f', 'x', 0, 10, 0.02),
      ], reranked: true);
      expect(r.map((e) => e.moment.chunkId), ['a', 'c', 'f']);
    });
  });

  test('drops 1/60 dense-only gibberish while keeping expanded-token matches',
      () {
    const rrfRanker = MomentRanker();
    const denseOnlyNoise = SermonMoment(
      chunkId: 'noise60',
      videoId: 'v1',
      title: 'Unrelated Sermon',
      channelName: 'c',
      quote: 'Nothing matching here.',
      startSeconds: 0,
      endSeconds: 10,
      score: 0.0167,
    );
    const expandedMatch = SermonMoment(
      chunkId: 'beatitudes',
      videoId: 'v2',
      title: 'Kingdom for the Needy',
      channelName: 'c',
      quote: 'Blessed are the poor in spirit.',
      startSeconds: 20,
      endSeconds: 40,
      score: 0.0165,
    );

    expect(
      rrfRanker.rank([denseOnlyNoise], query: 'asdfghjkl'),
      isEmpty,
    );
    expect(
      rrfRanker
          .rank(
            [expandedMatch],
            query: 'sermon on the mount',
            expandedQuery: 'Beatitudes blessed are the poor in spirit',
          )
          .map((e) => e.moment.chunkId),
      ['beatitudes'],
    );
  });
}

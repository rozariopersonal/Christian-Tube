import { describe, expect, it } from 'vitest';
import {
  formatMomentTime,
  getMomentThumbnailUrl,
  MomentRanker,
  RankableMoment,
} from './moment-ranker';

function makeMoment(overrides: Partial<RankableMoment> = {}): RankableMoment {
  return {
    id: overrides.id ?? 'm1',
    videoId: overrides.videoId ?? 'aaaaaaaaaaa',
    title: overrides.title ?? 'Faith Over Fear',
    speaker: overrides.speaker ?? 'Zac Poonen',
    startSeconds: overrides.startSeconds ?? 60,
    endSeconds: overrides.endSeconds ?? 90,
    score: overrides.score ?? 0.025,
    text: overrides.text ?? 'Walk by faith and not by sight.',
    tier: overrides.tier ?? 'related',
  };
}

describe('MomentRanker', () => {
  it('tiers Upstash HYBRID (RRF) scores relatively instead of hardcoded 0.78/0.68', () => {
    const ranker = new MomentRanker();
    const ranked = ranker.rank([
      makeMoment({ id: 'top', videoId: 'aaaaaaaaaaa', score: 0.033 }),
      makeMoment({ id: 'near', videoId: 'bbbbbbbbbbb', score: 0.031 }), // 0.939 -> best
      makeMoment({ id: 'strong', videoId: 'ccccccccccc', score: 0.027 }), // 0.818 -> strong
      makeMoment({ id: 'related', videoId: 'ddddddddddd', score: 0.019 }), // 0.575 -> related
      makeMoment({ id: 'tail', videoId: 'eeeeeeeeeee', score: 0.005 }), // 0.151 < 0.25 -> dropped
    ]);

    expect(ranked.map((r) => [r.moment.id, r.rank, r.tier])).toEqual([
      ['top', 1, 'best'],
      ['near', 2, 'best'],
      ['strong', 3, 'strong'],
      ['related', 4, 'related'],
    ]);
    expect(ranked[0].relevance).toBe(1);
    expect(ranked[0].moment.tier).toBe('best');
    expect(ranked[2].moment.tier).toBe('strong');
    expect(ranked[3].moment.tier).toBe('related');
  });

  it('drops non-positive and NaN scores', () => {
    const ranker = new MomentRanker();
    const ranked = ranker.rank([
      makeMoment({ id: 'zero', score: 0 }),
      makeMoment({ id: 'neg', score: -0.5 }),
      makeMoment({ id: 'nan', score: Number.NaN }),
      makeMoment({ id: 'ok', score: 0.02 }),
    ]);
    expect(ranked.map((r) => r.moment.id)).toEqual(['ok']);
  });

  it('applies lexical floor check for low RRF scores when query is provided', () => {
    const ranker = new MomentRanker();
    const ranked = ranker.rank(
      [
        makeMoment({
          id: 'match',
          videoId: 'aaaaaaaaaaa',
          score: 0.015,
          text: 'Grace is sufficient for you.',
        }),
        makeMoment({
          id: 'no-match',
          videoId: 'bbbbbbbbbbb',
          score: 0.015,
          title: 'Unrelated',
          text: 'Something completely different.',
        }),
      ],
      { query: 'grace' },
    );

    expect(ranked.map((r) => r.moment.id)).toEqual(['match']);
  });

  it('boosts exact phrase and all-token matches deterministically', () => {
    const ranker = new MomentRanker();
    const ranked = ranker.rank(
      [
        makeMoment({
          id: 'no-phrase',
          videoId: 'bbbbbbbbbbb',
          score: 0.025,
          title: 'General Sermon',
          text: 'Love one another.',
        }),
        makeMoment({
          id: 'exact-phrase',
          videoId: 'aaaaaaaaaaa',
          score: 0.022,
          title: 'New Covenant',
          text: 'God gives abundant grace and peace.',
        }),
      ],
      { query: 'grace and peace' },
    );

    expect(ranked[0].moment.id).toBe('exact-phrase');
    expect(ranked[0].tier).toBe('best');
  });

  it('deduplicates overlapping segments from the same video and caps per video', () => {
    const ranker = new MomentRanker({ maxPerVideo: 2, mergeGapSeconds: 15 });
    const ranked = ranker.rank([
      makeMoment({ id: 'a1', videoId: 'aaaaaaaaaaa', startSeconds: 100, endSeconds: 130, score: 0.033 }),
      makeMoment({ id: 'a-overlap', videoId: 'aaaaaaaaaaa', startSeconds: 140, endSeconds: 160, score: 0.031 }),
      makeMoment({ id: 'a2', videoId: 'aaaaaaaaaaa', startSeconds: 300, endSeconds: 330, score: 0.029 }),
      makeMoment({ id: 'a3-capped', videoId: 'aaaaaaaaaaa', startSeconds: 600, endSeconds: 630, score: 0.028 }),
      makeMoment({ id: 'b1', videoId: 'bbbbbbbbbbb', startSeconds: 10, endSeconds: 40, score: 0.027 }),
    ]);

    expect(ranked.map((r) => r.moment.id)).toEqual(['a1', 'a2', 'b1']);
    expect(MomentRanker.summarize(ranked)).toEqual({ momentCount: 3, videoCount: 2 });
  });

  it('breaks ties deterministically by videoId and startSeconds', () => {
    const ranker = new MomentRanker();
    const ranked = ranker.rank([
      makeMoment({ id: 'b', videoId: 'bbbbbbbbbbb', startSeconds: 10, endSeconds: 40, score: 0.025 }),
      makeMoment({ id: 'a-late', videoId: 'aaaaaaaaaaa', startSeconds: 120, endSeconds: 150, score: 0.025 }),
      makeMoment({ id: 'a-early', videoId: 'aaaaaaaaaaa', startSeconds: 20, endSeconds: 50, score: 0.025 }),
    ]);
    expect(ranked.map((r) => r.moment.id)).toEqual(['a-early', 'a-late', 'b']);
  });

  describe('reranked mode', () => {
    it('preserves server order, skips lexical boost, and tiers by position', () => {
      const ranker = new MomentRanker();
      const ranked = ranker.rank(
        [
          makeMoment({ id: 'c', videoId: 'ccccccccccc', score: 0.02, text: 'unrelated' }),
          makeMoment({ id: 'a', videoId: 'aaaaaaaaaaa', score: 0.032, title: 'grace and peace' }),
          makeMoment({ id: 'd', videoId: 'ddddddddddd', score: 0.018, text: 'other' }),
          makeMoment({ id: 'b', videoId: 'bbbbbbbbbbb', score: 0.03, text: 'more' }),
        ],
        { query: 'grace and peace', reranked: true },
      );

      expect(ranked.map((r) => r.moment.id)).toEqual(['c', 'a', 'd', 'b']);
      expect(ranked.map((r) => r.tier)).toEqual(['best', 'strong', 'strong', 'related']);
      expect(ranked[0].relevance).toBe(1);
      expect(ranked[3].relevance).toBeCloseTo(0.25, 9);
    });

    it('still merges overlaps, caps per video, and drops weak tail', () => {
      const ranker = new MomentRanker();
      const ranked = ranker.rank(
        [
          makeMoment({ id: 'a', videoId: 'aaaaaaaaaaa', startSeconds: 0, endSeconds: 30, score: 0.02 }),
          makeMoment({ id: 'b', videoId: 'aaaaaaaaaaa', startSeconds: 40, endSeconds: 60, score: 0.03 }),
          makeMoment({ id: 'c', videoId: 'aaaaaaaaaaa', startSeconds: 200, endSeconds: 220, score: 0.03 }),
          makeMoment({ id: 'd', videoId: 'aaaaaaaaaaa', startSeconds: 400, endSeconds: 420, score: 0.03 }),
          makeMoment({ id: 'e', videoId: 'bbbbbbbbbbb', startSeconds: 0, endSeconds: 10, score: 0.005 }),
          makeMoment({ id: 'f', videoId: 'ccccccccccc', startSeconds: 0, endSeconds: 10, score: 0.02 }),
        ],
        { reranked: true },
      );

      expect(ranked.map((r) => r.moment.id)).toEqual(['a', 'c', 'f']);
    });
  });
});

describe('formatMomentTime & getMomentThumbnailUrl', () => {
  it('formats minutes and hours cleanly', () => {
    expect(formatMomentTime(0)).toBe('0:00');
    expect(formatMomentTime(95)).toBe('1:35');
    expect(formatMomentTime(3665)).toBe('1:01:05');
    expect(formatMomentTime(-10)).toBe('0:00');
  });

  it('returns YouTube hqdefault thumbnail only for valid 11-char IDs', () => {
    expect(getMomentThumbnailUrl('dQw4w9WgXcQ')).toBe(
      'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
    expect(getMomentThumbnailUrl('short')).toBeNull();
    expect(getMomentThumbnailUrl('invalid id!')).toBeNull();
  });
});

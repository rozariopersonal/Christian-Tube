import { confidentBibleHits, fallbackBibleHits } from './bible-search-precision';
import type { BibleSearchHit } from './bible.service';

function hit(text: string, score: number): BibleSearchHit {
  return {
    id: text, text, score, kind: 'verse', bookNumber: 1, bookName: 'Genesis',
    chapter: 1, verse: 1, endVerse: null, reference: 'Genesis 1:1',
  };
}

describe('Bible search confidence', () => {
  it('requires a high score and whole-word matches for every subject term', () => {
    const exact = hit('Judas did not die', 0.86);
    expect(confidentBibleHits('Judas not die', [
      hit('Judah did not die', 0.99), hit('Judas did die', 0.99),
      hit('Judas did not die', 0.85), hit('Judas did not die', NaN), exact,
    ], 5)).toEqual([exact]);
  });

  it('normalizes possessives and limits results', () => {
    const first = hit('God’s word is a lamp', 0.9);
    expect(confidentBibleHits("God's word", [first, hit('God word', 0.9)], 1)).toEqual([first]);
    expect(confidentBibleHits('what is it', [first], 5)).toEqual([]);
  });

  it('requires stronger scores and substantial overlap during an outage', () => {
    const good = hit('Lord require mercy', 0.88);
    expect(fallbackBibleHits('Lord require justice', [
      hit('Lord require justice', 0.87), hit('Lord mercy', 0.98),
      hit('Judah justice', 0.99), good,
    ], 1)).toEqual([good]);
    expect(fallbackBibleHits('what is it', [good], 5)).toEqual([]);
    expect(fallbackBibleHits('Lord', [hit('Lord', Infinity)], 5)).toEqual([]);
    expect(fallbackBibleHits('Lord does not require justice', [hit('Lord require justice', 0.95)], 5)).toEqual([]);
  });
});

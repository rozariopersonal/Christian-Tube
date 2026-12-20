import { rankBibleCandidates } from './bible-search-ranking';
import type { BibleSearchHit } from './bible.service';

function hit(book: number, chapter: number, verse: number, endVerse?: number): BibleSearchHit {
  return {
    id: `${book}:${chapter}:${verse}`, score: 0.8,
    kind: endVerse ? 'passage' : 'verse', bookNumber: book, bookName: 'Book',
    chapter, verse, endVerse: endVerse ?? null, reference: 'ref', text: 'text',
  };
}

describe('rankBibleCandidates', () => {
  it('promotes agreement and removes duplicate references', () => {
    const a = hit(33, 6, 8);
    const b = hit(5, 10, 12, 13);
    const result = rankBibleCandidates([b, a], [a, b, a], 5);
    expect(result).toHaveLength(2);
    expect(result[0].bookNumber).toBe(33);
  });

  it('removes overlapping windows and respects the limit', () => {
    const result = rankBibleCandidates([hit(5, 10, 12, 13), hit(5, 10, 13)], [hit(33, 6, 8)], 2);
    expect(result.map((r) => r.bookNumber)).toEqual([33, 5]);
  });
});

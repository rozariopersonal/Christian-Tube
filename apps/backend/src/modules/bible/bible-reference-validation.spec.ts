import { parseBibleReferences } from './bible-reference-validation';

describe('parseBibleReferences', () => {
  it('accepts ranked verses and ranges and removes duplicates', () => {
    expect(parseBibleReferences([[33, 6, 8], [33, 6, 8], [5, 10, 12, 13]])).toEqual([
      { book: 33, chapter: 6, verse: 8 },
      { book: 5, chapter: 10, verse: 12, endVerse: 13 },
    ]);
  });

  it('rejects malformed and out of bounds entries', () => {
    expect(parseBibleReferences(null)).toEqual([]);
    expect(parseBibleReferences([
      [0, 1, 1], [67, 1, 1], [1, 151, 1], [1, 1, 177], [1, 1, 2, 1],
    ])).toEqual([]);
    expect(parseBibleReferences([
      ['1', 1, 1], [1, 1, 1.5], [1, 1], [1, 1, 1, 10], 'bad',
    ])).toEqual([]);
  });

  it('limits the number of references', () => {
    expect(parseBibleReferences(Array.from({ length: 10 }, (_, i) => [1, 1, i + 1]))).toHaveLength(5);
  });
});

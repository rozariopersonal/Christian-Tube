import { describe, expect, it, vi } from 'vitest';
import { SelectedBibleVerse } from './bible-verse-selection';
import { resolveBibleSelection } from './bible-selection-resolver';

const first: SelectedBibleVerse = {
  bookNumber: 43, bookName: 'John', chapter: 3, verse: 2, text: 'Old text',
};

describe('Bible selection translation', () => {
  it('replaces text and names across chapters and loads each chapter once', async () => {
    const load = vi.fn(async (_book: number, chapter: number) => [
      { verse: 2, text: `New ${chapter}` }, { verse: 3, text: 'New three' },
    ]);
    const result = await resolveBibleSelection([
      first, { ...first, verse: 3 }, { ...first, chapter: 4 },
    ], load, () => 'Localized John');
    expect(load).toHaveBeenCalledTimes(2);
    expect(result).toEqual([
      { ...first, bookName: 'Localized John', text: 'New 3' },
      { ...first, bookName: 'Localized John', verse: 3, text: 'New three' },
      { ...first, bookName: 'Localized John', chapter: 4, text: 'New 4' },
    ]);
  });

  it('omits missing or unavailable verses and deduplicates references', async () => {
    const result = await resolveBibleSelection([
      first, first, { ...first, verse: 9 }, { ...first, chapter: 4 },
    ], async (_book, chapter) => {
      if (chapter === 4) throw new Error('Unavailable');
      return [{ verse: 2, text: 'New' }];
    }, () => 'John');
    expect(result).toEqual([{ ...first, text: 'New' }]);
    expect(await resolveBibleSelection([], async () => [], () => '')).toEqual([]);
  });
});

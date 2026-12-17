import { describe, expect, it } from 'vitest';
import { toggleVerse, verseSelectionReference, verseSelectionText } from './bible-verse-selection';

const genesis = (chapter: number, verse: number) => ({
  bookNumber: 1,
  bookName: 'Genesis',
  chapter,
  verse,
  text: `Text ${chapter}:${verse}`,
});

describe('Bible verse selection', () => {
  it('independently toggles equal verse numbers in different chapters', () => {
    const first = genesis(1, 2);
    const second = genesis(2, 2);
    const selection = toggleVerse(toggleVerse([], first), second);
    expect(toggleVerse(selection, first)).toEqual([second]);
  });

  it('sorts in canonical order and does not include gaps in reference ranges', () => {
    expect(
      verseSelectionReference([genesis(2, 1), genesis(1, 5), genesis(1, 3), genesis(1, 2)]),
    ).toBe('Genesis 1:2–3,5; Genesis 2:1');
  });

  it('copies selected text with the correct chapter per verse', () => {
    expect(verseSelectionText([genesis(2, 1), genesis(1, 1)], 'kjv')).toBe(
      'Genesis 1:1; Genesis 2:1 (KJV)\nGenesis 1:1 — Text 1:1\nGenesis 2:1 — Text 2:1',
    );
  });
});

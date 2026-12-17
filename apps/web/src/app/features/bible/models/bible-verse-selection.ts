import type { BibleVerse } from './bible.model';

export interface BibleVerseLocation {
  bookNumber: number;
  bookName: string;
  chapter: number;
}

export type SelectedBibleVerse = BibleVerse & BibleVerseLocation;

export function verseSelectionKey(v: SelectedBibleVerse): string {
  return `verse-${v.bookNumber}-${v.chapter}-${v.verse}`;
}

export function canonicalVerses(selection: readonly SelectedBibleVerse[]): SelectedBibleVerse[] {
  return [...selection].sort(
    (a, b) => a.bookNumber - b.bookNumber || a.chapter - b.chapter || a.verse - b.verse,
  );
}

export function toggleVerse(
  selection: readonly SelectedBibleVerse[],
  verse: SelectedBibleVerse,
): SelectedBibleVerse[] {
  const key = verseSelectionKey(verse);
  const remaining = selection.filter((v) => verseSelectionKey(v) !== key);
  return remaining.length === selection.length ? [...selection, verse] : remaining;
}

export function verseSelectionReference(selection: readonly SelectedBibleVerse[]): string {
  const groups = new Map<string, { location: SelectedBibleVerse; numbers: number[] }>();
  for (const v of canonicalVerses(selection)) {
    const key = `${v.bookNumber}:${v.chapter}`;
    const group = groups.get(key) ?? { location: v, numbers: [] };
    group.numbers.push(v.verse);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ location, numbers }) => {
      const ranges: string[] = [];
      for (let i = 0; i < numbers.length; i++) {
        const start = numbers[i];
        while (numbers[i + 1] === numbers[i] + 1) i++;
        ranges.push(start === numbers[i] ? String(start) : `${start}–${numbers[i]}`);
      }
      return `${location.bookName} ${location.chapter}:${ranges.join(',')}`;
    })
    .join('; ');
}

export function verseSelectionText(
  selection: readonly SelectedBibleVerse[],
  version: string,
): string {
  return [
    `${verseSelectionReference(selection)} (${version.toUpperCase()})`,
    ...canonicalVerses(selection).map((v) => `${verseSelectionReference([v])} — ${v.text}`),
  ].join('\n');
}

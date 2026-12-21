import type { BibleVerse } from './bible.model';
import { SelectedBibleVerse, verseSelectionKey } from './bible-verse-selection';

/** Replaces selected text with verses from the new translation. */
export async function resolveBibleSelection(
  selection: readonly SelectedBibleVerse[],
  loadChapter: (book: number, chapter: number) => Promise<readonly BibleVerse[]>,
  bookName: (book: number) => string,
): Promise<SelectedBibleVerse[]> {
  const chapters = new Map<string, Promise<readonly BibleVerse[]>>();
  for (const target of selection) {
    const key = `${target.bookNumber}:${target.chapter}`;
    if (!chapters.has(key)) {
      chapters.set(key, Promise.resolve()
        .then(() => loadChapter(target.bookNumber, target.chapter))
        .catch(() => []));
    }
  }
  const rows = new Map(await Promise.all(
    [...chapters].map(async ([key, pending]) => [key, await pending] as const),
  ));
  const resolved = new Map<string, SelectedBibleVerse>();
  for (const target of selection) {
    const row = rows.get(`${target.bookNumber}:${target.chapter}`)
      ?.find((verse) => verse.verse === target.verse);
    if (!row) continue;
    const next = { ...row, bookNumber: target.bookNumber, chapter: target.chapter,
      bookName: bookName(target.bookNumber) };
    resolved.set(verseSelectionKey(next), next);
  }
  return [...resolved.values()];
}

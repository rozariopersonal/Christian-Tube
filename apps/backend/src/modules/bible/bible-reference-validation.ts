export interface BibleReference {
  book: number;
  chapter: number;
  verse: number;
  endVerse?: number;
}

export const MAX_REFERENCE_COUNT = 5;
export const MAX_REFERENCE_VERSES = 8;

/** Checks shape and bounds. Existence is checked when fetching the verses. */
export function parseBibleReferences(value: unknown): BibleReference[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const refs: BibleReference[] = [];
  for (const entry of value.slice(0, MAX_REFERENCE_COUNT)) {
    if (!Array.isArray(entry) || (entry.length !== 3 && entry.length !== 4) ||
        !entry.every((n) => Number.isSafeInteger(n))) continue;
    const [book, chapter, verse, end] = entry as number[];
    if (book < 1 || book > 66 || chapter < 1 || chapter > 150 ||
        verse < 1 || verse > 176 || (end !== undefined &&
        (end < verse || end > 176 || end - verse + 1 > MAX_REFERENCE_VERSES))) continue;
    const endVerse = end !== undefined && end > verse ? end : undefined;
    const key = `${book}:${chapter}:${verse}:${endVerse ?? verse}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ book, chapter, verse, ...(endVerse ? { endVerse } : {}) });
  }
  return refs;
}

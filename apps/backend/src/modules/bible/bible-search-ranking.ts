import type { BibleSearchHit } from './bible.service';

function referenceKey(hit: BibleSearchHit): string {
  if (hit.bookNumber == null || hit.chapter == null || hit.verse == null) return hit.id;
  return `${hit.bookNumber}:${hit.chapter}:${hit.verse}:${hit.endVerse ?? hit.verse}`;
}

/** Fuse positions because provider scores and model ranks have different scales. */
export function rankBibleCandidates(
  vector: BibleSearchHit[],
  ai: BibleSearchHit[],
  limit: number,
): BibleSearchHit[] {
  const entries = new Map<string, { hit: BibleSearchHit; score: number }>();
  for (const [list, weight] of [[vector, 1], [ai, 1.2]] as const) {
    const seen = new Set<string>();
    list.forEach((hit, index) => {
      const key = referenceKey(hit);
      if (seen.has(key)) return;
      seen.add(key);
      const previous = entries.get(key);
      const contribution = weight / (60 + index + 1);
      entries.set(key, { hit: previous?.hit ?? hit, score: (previous?.score ?? 0) + contribution });
    });
  }
  const ranked = [...entries.values()].sort((a, b) => b.score - a.score);
  const kept: BibleSearchHit[] = [];
  for (const entry of ranked) {
    const hit = entry.hit;
    const overlaps = kept.some((other) =>
      hit.bookNumber != null && hit.chapter != null && hit.verse != null &&
      other.bookNumber === hit.bookNumber && other.chapter === hit.chapter && other.verse != null &&
      hit.verse <= (other.endVerse ?? other.verse) && other.verse <= (hit.endVerse ?? hit.verse),
    );
    if (overlaps) continue;
    kept.push({ ...hit, score: Math.min(1, entry.score * 61 / 2.2) });
    if (kept.length >= limit) break;
  }
  return kept;
}

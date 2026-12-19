import type { BibleSearchHit } from './bible.service';

// Calibrated against the live 42-query Bible search evaluation set.
export const MIN_CONFIDENT_VECTOR_SCORE = 0.86;

// Keep negation and subject words. Similar names must match as whole words.
const QUERY_WORDS = new Set(
  'a an the of from to in on for is are was were be been being do does did how what who where when why can could should would i me my we us our you your he his him she her it its and or as at by with about many much some'.split(' '),
);
const NEGATION_WORDS = new Set(['no', 'not', 'never', 'nothing', 'without', 'neither', 'nor']);

function words(text: string): string[] {
  return text.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z0-9]+/g) ?? [];
}

/** Require both a high similarity score and every meaningful query word. */
export function confidentBibleHits(
  query: string,
  hits: BibleSearchHit[],
  limit: number,
): BibleSearchHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  return hits.filter((hit) => {
    if (!Number.isFinite(hit.score) || hit.score < MIN_CONFIDENT_VECTOR_SCORE) return false;
    const textWords = new Set(words(hit.text));
    return terms.every((term) => textWords.has(term));
  }).slice(0, limit);
}

function queryTerms(query: string): string[] {
  return [...new Set(words(query).filter((word) => !QUERY_WORDS.has(word)))];
}

/** A stricter score floor and substantial word overlap limit outage results. */
export function fallbackBibleHits(
  query: string,
  hits: BibleSearchHit[],
  limit: number,
): BibleSearchHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  return hits.filter((hit) => {
    if (!Number.isFinite(hit.score) || hit.score < 0.88) return false;
    const textWords = new Set(words(hit.text));
    if (terms.some((term) => NEGATION_WORDS.has(term) && !textWords.has(term))) return false;
    return terms.filter((term) => textWords.has(term)).length / terms.length >= 2 / 3;
  }).slice(0, limit);
}

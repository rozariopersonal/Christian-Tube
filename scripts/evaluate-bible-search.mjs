import { readFile } from 'node:fs/promises';

// Supply two API base URLs with AI disabled and enabled respectively.
const [baseline, enhanced] = process.argv.slice(2);
if (!baseline || !enhanced) {
  console.error('Usage: node scripts/evaluate-bible-search.mjs <baseline-api-base> <enhanced-api-base>');
  process.exit(1);
}
const cases = JSON.parse(await readFile(new URL('./bible-search-evaluation.json', import.meta.url), 'utf8'));
function matches(hit, ref) {
  const [book, chapter, start, end = start] = ref;
  return hit.bookNumber === book && hit.chapter === chapter &&
    hit.verse <= end && (hit.endVerse ?? hit.verse) >= start;
}
async function evaluate(base) {
  const scores = [];
  for (const test of cases) {
    const url = new URL('api/bible/search', base.replace(/\/?$/, '/'));
    url.searchParams.set('q', test.q);
    url.searchParams.set('limit', '5');
    const started = Date.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Search returned HTTP ${response.status}`);
    const { results } = await response.json();
    if (!Array.isArray(results)) throw new Error('Invalid search response');
    const hits = results.slice(0, 5);
    const first = hits.findIndex((hit) => test.refs.some((ref) => matches(hit, ref)));
    const found = test.refs.filter((ref) => hits.some((hit) => matches(hit, ref))).length;
    scores.push({
      rr: test.refs.length ? (first < 0 ? 0 : 1 / (first + 1)) : null,
      recall: test.refs.length ? found / test.refs.length : null,
      unrelated: test.refs.length ? null : Number(hits.length > 0),
      ms: Date.now() - started,
    });
  }
  const mean = (key) => {
    const values = scores.map((s) => s[key]).filter((n) => n !== null);
    return values.reduce((a, b) => a + b, 0) / (values.length || 1);
  };
  const latencies = scores.map((s) => s.ms).sort((a, b) => a - b);
  return {
    MRR: mean('rr').toFixed(3), recallAt5: mean('recall').toFixed(3),
    unrelatedQueryResultRate: mean('unrelated').toFixed(3),
    p95Ms: latencies[Math.ceil(latencies.length * 0.95) - 1],
  };
}
console.log('Baseline', await evaluate(baseline));
console.log('Enhanced', await evaluate(enhanced));

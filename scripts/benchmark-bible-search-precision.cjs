// Run with UPSTASH_VECTOR_REST_URL and UPSTASH_VECTOR_REST_TOKEN set.
// Pass --snapshot <file> to evaluate previously captured raw vector responses.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
process.env.TS_NODE_PROJECT = path.join(root, 'apps/backend/tsconfig.json');
require(path.join(root, 'apps/backend/node_modules/ts-node/register/transpile-only'));
const { confidentBibleHits, fallbackBibleHits } = require(
  path.join(root, 'apps/backend/src/modules/bible/bible-search-precision.ts'),
);
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'bible-search-evaluation.json'), 'utf8'));

async function fetchHits(query) {
  const url = process.env.UPSTASH_VECTOR_REST_URL?.replace(/\/+$/, '');
  const token = process.env.UPSTASH_VECTOR_REST_TOKEN;
  if (!url || !token) throw Error('Set the Upstash vector URL and token.');
  const replies = await Promise.all(['', '/windows'].map(async (namespace) => {
    const response = await fetch(url + '/query-data' + namespace, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: query, topK: 25, includeMetadata: true, queryMode: 'DENSE' }),
    });
    if (!response.ok) throw Error('Vector HTTP ' + response.status);
    return (await response.json()).result || [];
  }));
  return replies.flat();
}

function relevant(hit, refs) {
  return refs.some(([book, chapter, verse, end = verse]) =>
    hit.bookNumber === book && hit.chapter === chapter &&
    hit.verse <= end && (hit.endVerse ?? hit.verse) >= verse);
}

async function main() {
  const snapshotIndex = process.argv.indexOf('--snapshot');
  const snapshot = snapshotIndex < 0 ? null :
    JSON.parse(fs.readFileSync(process.argv[snapshotIndex + 1], 'utf8'));
  const stats = { queries: 0, rawTopCorrect: 0, confidentQueries: 0, confidentTopCorrect: 0,
    confidentHits: 0, confidentCorrect: 0, fallbackQueries: 0, fallbackHits: 0, fallbackCorrect: 0 };
  for (const item of cases) {
    const raw = snapshot ? snapshot.find((row) => row.q === item.q)?.hits : await fetchHits(item.q);
    if (!raw) throw Error('Missing snapshot query: ' + item.q);
    const unique = new Map();
    for (const hit of raw) {
      const m = hit.metadata || {};
      const mapped = { id: hit.id, score: hit.score, bookNumber: Number(m.b), chapter: Number(m.c),
        verse: Number(m.v), endVerse: m.endV == null ? null : Number(m.endV), text: m.text || '' };
      if (!unique.has(hit.id) || unique.get(hit.id).score < hit.score) unique.set(hit.id, mapped);
    }
    const hits = [...unique.values()].sort((a, b) => b.score - a.score);
    const confident = confidentBibleHits(item.q, hits, 5);
    stats.queries++;
    stats.rawTopCorrect += Number(Boolean(hits[0] && relevant(hits[0], item.refs)));
    if (confident.length) {
      stats.confidentQueries++;
      stats.confidentTopCorrect += Number(relevant(confident[0], item.refs));
      stats.confidentHits += confident.length;
      stats.confidentCorrect += confident.filter((hit) => relevant(hit, item.refs)).length;
    } else {
      const fallback = fallbackBibleHits(item.q, hits, 5);
      stats.fallbackQueries += Number(fallback.length > 0);
      stats.fallbackHits += fallback.length;
      stats.fallbackCorrect += fallback.filter((hit) => relevant(hit, item.refs)).length;
    }
  }
  console.log(JSON.stringify(stats, null, 2));
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });

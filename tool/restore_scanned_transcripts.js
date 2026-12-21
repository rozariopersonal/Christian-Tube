// Two source EPUBs contain images only. Preserve their published text
// transcriptions after verifying every freshly fetched scan against the
// original published scans. Never write to the published baseline.
const fs = require('node:fs');
const path = require('node:path');
const { MARKER, contentRoot, contains } = require('./lib/content_stage');
const { bookDirectory, readBook, readJson } = require('./lib/book_records');
const { scanFingerprint, matchesFingerprint } = require('./lib/scan_fingerprint');
const provenance = require('./cfc_scanned_transcripts.json');

if (!process.env.CFC_STAGE_ROOT) throw new Error('A prepared stage is required');
const root = contentRoot(path.join(__dirname, '..'));
const marker = readJson(path.join(root, MARKER));
if (marker.part !== 'books' || !marker.baselineRevision) throw new Error('Invalid book stage');
const baseline = path.resolve(marker.baseline);
if (contains(root, baseline) || contains(baseline, root)) throw new Error('Baseline overlaps stage');
const originalBooks = path.join(baseline, 'books');
const stagedBooks = path.join(root, 'releases', 'books');
const original = readJson(path.join(originalBooks, 'catalog.json'));
const catalogPath = path.join(stagedBooks, 'catalog.json');
const catalog = readJson(catalogPath);
const verified = [];

// Verify every book before modifying any staged content.
for (const [id, expected] of Object.entries(provenance.books)) {
  const book = original.find(entry => entry.id === id && entry.lang === 'ta');
  if (!book || !catalog.some(entry => entry.id === id)) throw new Error(`Missing catalog entry ${id}`);
  const target = bookDirectory(stagedBooks, book);
  if (!contains(stagedBooks, target) || target === stagedBooks) throw new Error('Invalid book directory');
  const actual = scanFingerprint(path.join(target, 'pages'));
  if (!matchesFingerprint(actual, expected)) {
    throw new Error(`${id}: freshly fetched scans differ from original scans (${actual.count} pages, ${actual.sha256})`);
  }
  const transcription = readBook(originalBooks, book);
  if (transcription.content.some(line => line.contentType === 'img' || line.text.includes('\uFFFD'))) {
    throw new Error(`${id}: published transcription is invalid`);
  }
  verified.push({ book, target, source: transcription.dir, actual });
}

for (const { book, target, source } of verified) {
  // The directory is a known book inside the isolated stage, created by the scan fetcher.
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
  const index = catalog.findIndex(entry => entry.id === book.id);
  catalog[index] = book;
  console.log(`Verified original scans and retained published transcription for ${book.id}`);
}
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2));
fs.writeFileSync(path.join(root, 'apps', 'mobile', 'assets', 'books', 'catalog.json'), JSON.stringify(catalog, null, 2));
fs.writeFileSync(path.join(root, 'transcription-provenance.json'), JSON.stringify({
  sourceRevision: provenance.sourceRevision,
  verified: verified.map(({ book, actual }) => ({ id: book.id, ...actual })),
}, null, 2));

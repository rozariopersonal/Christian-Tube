// Diagnose one published book in a temporary stage without changing releases.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { MARKER } = require('./lib/content_stage');
const { readJson, bookDirectory } = require('./lib/book_records');

const [baselineArg, id] = process.argv.slice(2);
if (!baselineArg || !id) throw new Error('Usage: node tool/probe_cfc_book.js <published-releases> <book-id>');
const baseline = path.resolve(baselineArg);
const catalog = readJson(path.join(baseline, 'books', 'catalog.json'), false);
const book = catalog.find(entry => entry.id === id);
if (!book || book.lang !== 'ta') throw new Error('A published Tamil book ID is required');
const dir = bookDirectory(path.join(baseline, 'books'), book);
const toc = readJson(path.join(dir, 'toc.json'), false);
const first = readJson(path.join(dir, 'chapters', `${toc.chapters[0].chapterIndex}.json`), false);
const imageBookIds = first.some(line => line.contentType === 'img') ? [id] : [];
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'cfc-book-probe-'));
try {
  const books = path.join(stage, 'releases', 'books');
  fs.mkdirSync(books, { recursive: true });
  fs.copyFileSync(path.join(baseline, 'books', 'catalog.json'), path.join(books, 'catalog.json'));
  const app = path.join(stage, 'apps', 'mobile', 'assets', 'books', 'catalog.json');
  fs.mkdirSync(path.dirname(app), { recursive: true });
  fs.copyFileSync(path.join(books, 'catalog.json'), app);
  fs.writeFileSync(path.join(stage, MARKER), JSON.stringify({ kind: 'cfc-content-rebuild', imageBookIds }));
  const script = imageBookIds.length ? 'scrape_tamil_image_books.js' : 'scrape_tamil_book.js';
  const result = spawnSync(process.execPath, [path.join(__dirname, script), id], {
    env: { ...process.env, CFC_STAGE_ROOT: stage }, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  const output = path.join(books, 'ta', id);
  if (result.status || !fs.existsSync(path.join(output, 'toc.json'))) process.exitCode = 1;
  else {
    const generated = readJson(path.join(output, 'toc.json'), false);
    let damaged = 0;
    for (const chapter of generated.chapters) {
      const file = path.join(output, 'chapters', `${chapter.chapterIndex}.json`);
      if (fs.readFileSync(file, 'utf8').includes('\uFFFD')) damaged++;
    }
    console.log(`Generated ${generated.chapters.length} chapters, ${damaged} contain replacement characters`);
    if (damaged) process.exitCode = 1;
  }
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}

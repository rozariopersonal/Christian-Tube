// Compare a staged rebuild with the currently published corpus. Never writes to the baseline.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const { readJson, readBook } = require('./lib/book_records');
const { retainedText } = require('./lib/content_comparison');
const { duplicateChapter } = require('./lib/book_milestones');
const { stripSiteFooter, NUMBERED_BOOKLETS } = require('./lib/book_source_cleanup');
const { decodeEntities } = require('./lib/article_body');
const { validateArticleContent } = require('./lib/article_content');
const { imageDimensions } = require('./lib/book_covers');
const { contentRoot } = require('./lib/content_stage');

const root = contentRoot(path.join(__dirname, '..'));
if (!process.env.CFC_STAGE_ROOT) throw new Error('A prepared stage is required');
const marker = JSON.parse(fs.readFileSync(path.join(root, '.cfc-rebuild-stage.json'), 'utf8'));
const baseline = marker.baseline;
const part = marker.part;
const sourcesOnly = process.argv.includes('--sources-only');
const errors = [];
const report = { part, baselineRevision: marker.baselineRevision, checked: 0, changed: 0, errors };

function issue(message) { errors.push(message); }
function compare(name, previous, next) {
  if (previous !== next) report.changed++;
  if (previous.length > 200) {
    const retained = retainedText(previous, next);
    if (retained < 0.75) issue(`${name}: only ${(retained * 100).toFixed(1)}% of published text shingles retained`);
  }
}
function articleText(article) {
  return article.lines.map(line => typeof line === 'string' ? line : line.text || '').join('\n');
}
function withDatabase(file, callback) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cfc-check-'));
  const dbPath = path.join(tmp, 'check.sqlite');
  let db;
  try {
    fs.writeFileSync(dbPath, zlib.gunzipSync(fs.readFileSync(file)));
    db = new DatabaseSync(dbPath, { readOnly: true });
    const integrity = db.prepare('PRAGMA integrity_check').get();
    if (Object.values(integrity)[0] !== 'ok') throw new Error('SQLite integrity check failed');
    callback(db);
  } finally {
    if (db) db.close();
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    fs.rmdirSync(tmp);
  }
}

function articleFiles(dir) {
  return fs.readdirSync(dir).filter(file => /^\d{4}_\d{2}_\d{2}\.json$/.test(file));
}
function verifyArticles() {
  const failures = path.join(root, 'fetch-errors.json');
  if (fs.existsSync(failures)) {
    for (const failure of readJson(failures)) issue(`Fetch ${failure.source}: ${failure.error}`);
  }
  const oldDir = path.join(baseline, 'articles');
  const newDir = path.join(root, 'releases', 'articles');
  const dirs = fs.readdirSync(oldDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && articleFiles(path.join(oldDir, entry.name)).length);
  for (const dir of dirs) {
    const source = path.join(oldDir, dir.name);
    const target = path.join(newDir, dir.name);
    if (!fs.existsSync(target)) { issue(`Missing article language ${dir.name}`); continue; }
    for (const file of articleFiles(source)) {
      try {
        const old = readJson(path.join(source, file), false);
        const fresh = readJson(path.join(target, file));
        if (fresh.id !== old.id || !fresh.title || !Array.isArray(fresh.lines)) throw new Error('Invalid article');
        validateArticleContent(fresh.title, fresh.lines);
        compare(`${dir.name}/${file}`, articleText(old), articleText(fresh));
        report.checked++;
      } catch (error) { issue(`${dir.name}/${file}: ${error.message}`); }
    }
    const sqliteLang = dir.name === 'wftw' ? 'en' : dir.name;
    try {
      withDatabase(path.join(newDir, sqliteLang, 'articles.sqlite.gz'), db => {
        const rows = db.prepare('SELECT id, title, date, lines_json FROM articles').all();
        const files = articleFiles(target);
        if (rows.length !== files.length) throw new Error('SQLite article count differs from JSON');
        for (const row of rows) {
          const article = readJson(path.join(target, `${row.id}.json`));
          if (row.title !== article.title || row.date !== article.date || row.lines_json !== JSON.stringify(article.lines)) {
            throw new Error(`SQLite differs for ${row.id}`);
          }
        }
      });
    } catch (error) { issue(`${dir.name} SQLite: ${error.message}`); }
  }
  try {
    withDatabase(path.join(newDir, 'wftw_feed.sqlite.gz'), db => {
      const rows = db.prepare('SELECT article_id, article_title FROM wftw_verses').all();
      const files = articleFiles(path.join(newDir, 'wftw'));
      if (rows.length !== files.length) throw new Error('English feed count differs from JSON');
      for (const row of rows) {
        const article = readJson(path.join(newDir, 'wftw', `${row.article_id}.json`));
        if (row.article_title !== article.title) throw new Error(`English feed differs for ${row.article_id}`);
      }
    });
  } catch (error) { issue(`English feed SQLite: ${error.message}`); }
}

function checkImages(book) {
  for (const line of book.content.filter(row => row.contentType === 'img')) {
    if (path.basename(line.text) !== line.text) throw new Error('Invalid image filename');
    const image = fs.readFileSync(path.join(book.dir, 'pages', line.text));
    const jpeg = image[0] === 0xff && image[1] === 0xd8;
    const png = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const webp = image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP';
    const gif = image.toString('ascii', 0, 3) === 'GIF';
    if (!jpeg && !png && !webp && !gif) throw new Error(`Invalid image ${line.text}`);
  }
}
function checkBookDatabase(file, expected) {
  withDatabase(file, db => {
    const books = db.prepare('SELECT id FROM books').all();
    if (books.length !== expected.length) throw new Error('SQLite book count differs from catalog');
    const rows = db.prepare('SELECT page_number, line_number, chapter_index, content_type, text FROM book_content WHERE book_id = ?');
    for (const { id, data } of expected) {
      const actual = rows.all(id);
      const key = row => `${row.page_number}/${row.line_number}/${row.chapter_index}`;
      const values = new Map(actual.map(row => [key(row), `${row.content_type}\0${row.text}`]));
      if (values.size !== data.content.length) throw new Error(`SQLite line count differs for ${id}`);
      for (const row of data.content) {
        if (values.get(`${row.page}/${row.line}/${row.chapterIndex}`) !== `${row.contentType || 'p'}\0${row.text}`) {
          throw new Error(`SQLite content differs for ${id}`);
        }
      }
    }
  });
}
function verifyBooks() {
  const oldDir = path.join(baseline, 'books');
  const newDir = path.join(root, 'releases', 'books');
  const oldCatalog = readJson(path.join(oldDir, 'catalog.json'), false);
  const newCatalog = readJson(path.join(newDir, 'catalog.json'));
  const current = new Map(newCatalog.map(book => [book.id, book]));
  if (current.size !== oldCatalog.length || newCatalog.length !== oldCatalog.length) issue('Book catalog size differs');
  const byLanguage = new Map();
  for (const old of oldCatalog) {
    try {
      const book = current.get(old.id);
      if (!book || book.lang !== old.lang) throw new Error('Missing book or language changed');
      for (const key of ['title', 'author', 'subject', 'categories', 'description', 'createdAt']) {
        if (JSON.stringify(book[key]) !== JSON.stringify(old[key])) issue(`${old.id}: changed curated ${key}`);
      }
      const previous = readBook(oldDir, old, false);
      const data = readBook(newDir, book);
      if (JSON.stringify({ book, toc: data.toc, content: data.content }).includes('\uFFFD')) {
        throw new Error('Unicode replacement character in book');
      }
      const last = data.toc.chapters.at(-1);
      const finalLines = data.content.filter(row => row.chapterIndex === last.chapterIndex);
      if (stripSiteFooter(finalLines) !== finalLines) issue(`${old.id}: publisher footer in book`);
      if (NUMBERED_BOOKLETS.has(old.id) && data.toc.chapters.length !== 51) {
        issue(`${old.id}: incomplete numbered navigation`);
      }
      const chapters = data.toc.chapters.map(chapter => ({
        ...chapter, lines: data.content.filter(row => row.chapterIndex === chapter.chapterIndex),
      }));
      if (chapters.some((chapter, index) => index > 0 && duplicateChapter(chapters[index - 1], chapter))) {
        issue(`${old.id}: repeated adjacent chapter`);
      }
      const text = bookData => bookData.content.filter(row => row.contentType !== 'img').map(row => row.text).join('\n');
      compare(old.id, text(previous), text(data));
      const oldImages = previous.content.filter(row => row.contentType === 'img').length;
      const newImages = data.content.filter(row => row.contentType === 'img').length;
      if (oldImages && newImages !== oldImages) issue(`${old.id}: ${newImages} images, published ${oldImages}`);
      if (data.content.some(row => decodeEntities(row.text) !== row.text)) issue(old.id + ': encoded HTML entity in book');
      checkImages(data);
      if (book.coverFile) {
        if (path.basename(book.coverFile) !== book.coverFile) throw new Error('Invalid cover filename');
        const cover = fs.readFileSync(path.join(newDir, 'covers', book.coverFile));
        if (!imageDimensions(cover)) throw new Error('Invalid cover image');
      }
      if (!sourcesOnly) checkBookDatabase(path.join(newDir, book.lang, 'published', `${book.id}.sqlite.gz`), [{ id: book.id, data }]);
      if (!byLanguage.has(book.lang)) byLanguage.set(book.lang, []);
      byLanguage.get(book.lang).push({ id: book.id, data });
      report.checked++;
    } catch (error) { issue(`${old.id}: ${error.message}`); }
  }
  for (const [lang, books] of sourcesOnly ? [] : byLanguage) {
    try { checkBookDatabase(path.join(newDir, lang, 'books.sqlite.gz'), books); }
    catch (error) { issue(`${lang} SQLite: ${error.message}`); }
  }
}

if (part === 'articles') verifyArticles();
else if (part === 'books') verifyBooks();
else throw new Error(`Unknown rebuild part ${part}`);
fs.writeFileSync(path.join(root, sourcesOnly ? 'source-report.json' : 'report.json'), JSON.stringify(report, null, 2));
console.log(`Verified ${report.checked} ${part}; ${report.changed} text changes; ${errors.length} issues`);
for (const error of errors.slice(0, 30)) console.error(error);
if (!report.checked || errors.length) process.exitCode = 1;

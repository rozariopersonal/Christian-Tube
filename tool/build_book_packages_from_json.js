// Rebuild offline packages from the final, tagged chapter JSON in a prepared stage.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const { contentRoot } = require('./lib/content_stage');
const { readJson, readBook } = require('./lib/book_records');

if (!process.env.CFC_STAGE_ROOT) throw new Error('This builder requires a prepared CFC stage');
const root = contentRoot(path.join(__dirname, '..'));
const booksDir = path.join(root, 'releases', 'books');
const catalogPath = path.join(booksDir, 'catalog.json');
const catalog = readJson(catalogPath);
const work = path.join(root, 'sqlite-work');
fs.mkdirSync(work, { recursive: true });

const schema = `
  CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL,
    subject TEXT NOT NULL, categories TEXT NOT NULL, description TEXT, cover_file TEXT,
    total_pages INTEGER NOT NULL, total_lines INTEGER NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE book_chapters (book_id TEXT NOT NULL, chapter_index INTEGER NOT NULL,
    chapter_title TEXT NOT NULL, start_page INTEGER NOT NULL, start_line INTEGER NOT NULL,
    end_page INTEGER NOT NULL, end_line INTEGER NOT NULL, subtitles TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (book_id, chapter_index));
  CREATE TABLE book_content (book_id TEXT NOT NULL, page_number INTEGER NOT NULL,
    line_number INTEGER NOT NULL, chapter_index INTEGER NOT NULL, content_type TEXT NOT NULL,
    text TEXT NOT NULL, PRIMARY KEY (book_id, page_number, line_number));`;

function openPackage(file) {
  if (fs.existsSync(file)) fs.unlinkSync(file);
  const db = new DatabaseSync(file);
  db.exec(schema);
  return db;
}

function insertBook(db, book, toc, content) {
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      book.id, book.title, book.author || '', book.subject || '', JSON.stringify(book.categories || []),
      book.description || '', book.coverFile || null, toc.totalPages, content.length, book.createdAt || '1970-01-01T00:00:00Z');
    const chapter = db.prepare('INSERT INTO book_chapters VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const ch of toc.chapters) {
      chapter.run(book.id, ch.chapterIndex, ch.title, ch.startPage, ch.startLine, ch.endPage, ch.endLine,
        JSON.stringify(ch.subtitles || []));
    }
    const line = db.prepare('INSERT INTO book_content VALUES (?, ?, ?, ?, ?, ?)');
    for (const row of content) {
      line.run(book.id, row.page, row.line, row.chapterIndex, row.contentType || 'p', row.text);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function savePackage(db, file, destination) {
  db.close();
  const compressed = zlib.gzipSync(fs.readFileSync(file), { level: 9 });
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, compressed);
  fs.unlinkSync(file);
  return compressed.length;
}

for (const lang of new Set(catalog.map(book => book.lang))) {
  const combinedFile = path.join(work, `${lang}.sqlite`);
  const combined = openPackage(combinedFile);
  for (const book of catalog.filter(entry => entry.lang === lang)) {
    const { toc, content } = readBook(booksDir, book);
    insertBook(combined, book, toc, content);
    const singleFile = path.join(work, 'single.sqlite');
    const single = openPackage(singleFile);
    insertBook(single, book, toc, content);
    const published = path.join(booksDir, lang, 'published', `${book.id}.sqlite.gz`);
    const size = savePackage(single, singleFile, published);
    book.totalPages = toc.totalPages;
    book.totalLines = content.length;
    book.downloadSizeFormatted = `${(size / 1024).toFixed(1)} KB`;
    if (lang === 'en') {
      const legacy = path.join(booksDir, 'published', `${book.id}.sqlite.gz`);
      fs.mkdirSync(path.dirname(legacy), { recursive: true });
      fs.copyFileSync(published, legacy);
    }
  }
  const output = path.join(booksDir, lang, 'books.sqlite.gz');
  savePackage(combined, combinedFile, output);
  if (lang === 'en') fs.copyFileSync(output, path.join(booksDir, 'books.sqlite.gz'));
  console.log(`Built ${lang} book packages`);
}
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2));

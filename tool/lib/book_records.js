const fs = require('node:fs');
const path = require('node:path');
const { decodeUtf8 } = require('./utf8_stream');

function bookDirectory(booksDir, book) {
  return book.lang === 'en' ? path.join(booksDir, book.id) : path.join(booksDir, book.lang, book.id);
}

function readJson(file, strict = true) {
  const bytes = fs.readFileSync(file);
  return JSON.parse(strict ? decodeUtf8(bytes) : bytes.toString('utf8'));
}

/** Read the same chapter data used by the streaming and offline readers. */
function readBook(booksDir, book, strict = true) {
  const dir = bookDirectory(booksDir, book);
  const toc = readJson(path.join(dir, 'toc.json'), strict);
  if (toc.id !== book.id || !Array.isArray(toc.chapters) || !toc.chapters.length) {
    throw new Error(`Invalid table of contents for ${book.id}`);
  }
  const content = [];
  for (const chapter of toc.chapters) {
    const lines = readJson(path.join(dir, 'chapters', `${chapter.chapterIndex}.json`), strict);
    if (!Array.isArray(lines) || !lines.length) throw new Error(`Empty chapter ${book.id}/${chapter.chapterIndex}`);
    for (const line of lines) {
      if (!Number.isInteger(line.page) || !Number.isInteger(line.line) || typeof line.text !== 'string') {
        throw new Error(`Invalid line in ${book.id}/${chapter.chapterIndex}`);
      }
      content.push({ ...line, chapterIndex: chapter.chapterIndex });
    }
  }
  return { dir, toc, content };
}

module.exports = { bookDirectory, readJson, readBook };

// Repair the known overlapping chapter in checkpoints made before navigation was ordered.
const fs = require('node:fs');
const path = require('node:path');
const { contentRoot } = require('./lib/content_stage');
const { bookDirectory, readBook, readJson } = require('./lib/book_records');
const { repeatedChapterRatio, duplicateChapter } = require('./lib/book_milestones');

if (!process.env.CFC_STAGE_ROOT) throw new Error('A prepared stage is required');
const root = contentRoot(path.join(__dirname, '..'));
const books = path.join(root, 'releases', 'books');
const book = readJson(path.join(books, 'catalog.json')).find(entry => entry.id === 'the_way_of_wisdom');
if (!book) throw new Error('Missing The Way of Wisdom');
const data = readBook(books, book);
const last = data.toc.chapters.at(-1);
if (/^start of content$/i.test(last.title)) {
  const previous = data.content.filter(row => row.chapterIndex !== last.chapterIndex);
  const candidate = data.content.filter(row => row.chapterIndex === last.chapterIndex);
  if (repeatedChapterRatio(previous, candidate) < 0.95) {
    throw new Error('The trailing navigation chapter contains unexpected unique content');
  }
  const dir = bookDirectory(books, book);
  data.toc.chapters.pop();
  data.toc.totalPages = data.toc.chapters.at(-1).endPage;
  data.toc.totalLines = previous.length;
  fs.unlinkSync(path.join(dir, 'chapters', `${last.chapterIndex}.json`));
  fs.writeFileSync(path.join(dir, 'toc.json'), JSON.stringify(data.toc, null, 2));
  console.log('Removed the repeated navigation chapter from The Way of Wisdom');
}

// Some EPUBs repeat the same chapter at adjacent navigation links. Remove only
// chapters whose title and complete line sequence match the previous chapter.
const catalog = readJson(path.join(books, 'catalog.json'));
for (const entry of catalog) {
  const bookData = readBook(books, entry);
  const chapters = bookData.toc.chapters.map(chapter => ({
    ...chapter, lines: bookData.content.filter(row => row.chapterIndex === chapter.chapterIndex),
  }));
  const kept = [];
  const removed = new Set();
  for (const chapter of chapters) {
    if (kept.length && duplicateChapter(kept.at(-1), chapter)) removed.add(chapter.chapterIndex);
    else kept.push(chapter);
  }
  if (!removed.size) continue;
  const dir = bookDirectory(books, entry);
  let pageOffset = 0;
  const updated = [];
  for (const chapter of chapters) {
    if (removed.has(chapter.chapterIndex)) {
      pageOffset += chapter.endPage - chapter.startPage + 1;
      continue;
    }
    const { lines, ...metadata } = chapter;
    const index = updated.length + 1;
    updated.push({ ...metadata, chapterIndex: index,
      startPage: chapter.startPage - pageOffset, endPage: chapter.endPage - pageOffset });
    const output = lines.map(({ chapterIndex, ...line }) => ({ ...line, page: line.page - pageOffset }));
    fs.writeFileSync(path.join(dir, 'chapters', `${index}.json`), JSON.stringify(output, null, 2));
  }
  for (let index = updated.length + 1; index <= chapters.length; index++) {
    fs.unlinkSync(path.join(dir, 'chapters', `${index}.json`));
  }
  bookData.toc.chapters = updated;
  bookData.toc.totalPages -= pageOffset;
  bookData.toc.totalLines = kept.reduce((sum, chapter) => sum + chapter.lines.length, 0);
  fs.writeFileSync(path.join(dir, 'toc.json'), JSON.stringify(bookData.toc, null, 2));
  console.log(`Removed ${removed.size} repeated chapter(s) from ${entry.id}`);
}

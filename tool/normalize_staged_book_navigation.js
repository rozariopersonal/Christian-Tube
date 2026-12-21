// Repair the known overlapping chapter in checkpoints made before navigation was ordered.
const fs = require('node:fs');
const path = require('node:path');
const { contentRoot } = require('./lib/content_stage');
const { bookDirectory, readBook, readJson } = require('./lib/book_records');
const { repeatedChapterRatio } = require('./lib/book_milestones');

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

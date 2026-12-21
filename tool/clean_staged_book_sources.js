// Clean publisher navigation from staged books and restore numbered booklet navigation.
const fs = require('node:fs');
const path = require('node:path');
const { decodeEntities } = require('./lib/article_body');
const { contentRoot } = require('./lib/content_stage');
const { bookDirectory, readBook, readJson } = require('./lib/book_records');
const { stripSiteFooter, splitNumberedBooklet, NUMBERED_BOOKLETS } = require('./lib/book_source_cleanup');

if (!process.env.CFC_STAGE_ROOT) throw new Error('A prepared stage is required');
const root = contentRoot(path.join(__dirname, '..'));
const books = path.join(root, 'releases', 'books');
const catalog = readJson(path.join(books, 'catalog.json'));

function writeChapters(dir, toc, groups) {
  const previousCount = toc.chapters.length;
  const chapters = [];
  let page = 0, total = 0;
  for (const group of groups) {
    page++;
    const startPage = page;
    let line = 0, chars = 0;
    const output = [];
    for (const { chapterIndex, ...row } of group.lines) {
      if (chars && chars + row.text.length > 1500) { page++; line = 0; chars = 0; }
      output.push({ ...row, page, line: ++line });
      chars += row.text.length;
      total++;
    }
    const index = chapters.length + 1;
    chapters.push({ chapterIndex: index, title: group.title, startPage, startLine: 1, endPage: page, endLine: line });
    fs.writeFileSync(path.join(dir, 'chapters', `${index}.json`), JSON.stringify(output, null, 2));
  }
  for (let index = chapters.length + 1; index <= previousCount; index++) {
    fs.unlinkSync(path.join(dir, 'chapters', `${index}.json`));
  }
  Object.assign(toc, { chapters, totalPages: page, totalLines: total });
  fs.writeFileSync(path.join(dir, 'toc.json'), JSON.stringify(toc, null, 2));
}

for (const book of catalog) {
  const data = readBook(books, book);
  const dir = bookDirectory(books, book);
  for (const chapter of data.toc.chapters) {
    const file = path.join(dir, 'chapters', chapter.chapterIndex + '.json');
    const rows = readJson(file);
    let changed = false;
    for (const row of rows) {
      const decoded = decodeEntities(row.text);
      if (decoded !== row.text) { row.text = decoded; changed = true; }
    }
    if (changed) fs.writeFileSync(file, JSON.stringify(rows, null, 2));
  }
  const refreshed = readBook(books, book);
  const chapters = refreshed.toc.chapters.map(chapter => ({
    ...chapter, lines: refreshed.content.filter(row => row.chapterIndex === chapter.chapterIndex),
  }));
  const last = chapters.at(-1);
  const cleaned = stripSiteFooter(last.lines);
  if (cleaned !== last.lines) {
    if (!cleaned.length) throw new Error(`${book.id}: footer occupies the entire last chapter`);
    last.lines = cleaned;
    last.endPage = cleaned.at(-1).page;
    last.endLine = cleaned.at(-1).line;
    data.toc.chapters.at(-1).endPage = last.endPage;
    data.toc.chapters.at(-1).endLine = last.endLine;
    data.toc.totalPages = last.endPage;
    data.toc.totalLines = chapters.reduce((sum, chapter) => sum + chapter.lines.length, 0);
    const dir = bookDirectory(books, book);
    const output = cleaned.map(({ chapterIndex, ...line }) => line);
    fs.writeFileSync(path.join(dir, 'chapters', `${last.chapterIndex}.json`), JSON.stringify(output, null, 2));
    fs.writeFileSync(path.join(dir, 'toc.json'), JSON.stringify(data.toc, null, 2));
    console.log(`Removed site footer from ${book.id}`);
  }
  if (NUMBERED_BOOKLETS.has(book.id) && chapters.length === 1) {
    const groups = splitNumberedBooklet(chapters[0].lines);
    writeChapters(bookDirectory(books, book), data.toc, groups);
    console.log(`Restored numbered navigation for ${book.id}`);
  }
}

// Preserve curated authorship and catalog classification when source pages use defaults.
const fs = require('node:fs');
const path = require('node:path');
const { contentRoot, MARKER } = require('./lib/content_stage');
const { readJson, bookDirectory } = require('./lib/book_records');
const { mergeBookMetadata } = require('./lib/book_metadata');

if (!process.env.CFC_STAGE_ROOT) throw new Error('A prepared stage is required');
const root = contentRoot(path.join(__dirname, '..'));
const marker = readJson(path.join(root, MARKER));
if (marker.part !== 'books') throw new Error('Invalid book stage');
const books = path.join(root, 'releases', 'books');
const original = readJson(path.join(marker.baseline, 'books', 'catalog.json'), false);
const staged = new Map(readJson(path.join(books, 'catalog.json')).map(book => [book.id, book]));
if (original.length !== staged.size) throw new Error('Catalog size changed');
const catalog = original.map(book => {
  const fresh = staged.get(book.id);
  if (!fresh) throw new Error(`Missing ${book.id}`);
  const merged = mergeBookMetadata(book, fresh);
  const tocPath = path.join(bookDirectory(books, book), 'toc.json');
  const toc = readJson(tocPath);
  if (['title', 'author', 'subject'].some(key => toc[key] !== merged[key])) {
    for (const key of ['title', 'author', 'subject']) toc[key] = merged[key];
    fs.writeFileSync(tocPath, JSON.stringify(toc, null, 2));
  }
  return merged;
});
fs.writeFileSync(path.join(books, 'catalog.json'), JSON.stringify(catalog, null, 2));
console.log(`Preserved curated metadata for ${catalog.length} books`);

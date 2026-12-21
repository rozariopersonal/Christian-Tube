// Apply a complete, verified cover artifact to an isolated book stage.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { contentRoot, contains } = require('./lib/content_stage');
const { readJson } = require('./lib/book_records');
const { imageDimensions, imageExtension } = require('./lib/book_covers');

if (!process.env.CFC_STAGE_ROOT || !process.argv[2]) throw new Error('A stage and cover artifact are required');
const root = contentRoot(path.join(__dirname, '..'));
const artifact = path.resolve(process.argv[2]);
if (contains(root, artifact) || contains(artifact, root)) throw new Error('Cover artifact must be separate from stage');
const books = path.join(root, 'releases', 'books');
const catalogPath = path.join(books, 'catalog.json');
const catalog = readJson(catalogPath);
const report = readJson(path.join(artifact, 'report.json'));
const byId = new Map(report.results.map(entry => [entry.id, entry]));
if (report.errors.length || byId.size !== catalog.length || report.results.length !== catalog.length) {
  throw new Error('Cover artifact is incomplete');
}
const verified = catalog.map(book => {
  const result = byId.get(book.id);
  if (!result || path.basename(result.file) !== result.file) throw new Error(`Invalid cover for ${book.id}`);
  const bytes = fs.readFileSync(path.join(artifact, 'covers', result.file));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const dimensions = imageDimensions(bytes);
  if (hash !== result.sha256 || !dimensions || dimensions.width !== result.width || dimensions.height !== result.height) {
    throw new Error(`Cover integrity failed for ${book.id}`);
  }
  // Keep legacy files available while giving new catalog entries the correct MIME extension.
  const file = `${path.parse(result.file).name}.${imageExtension(bytes)}`;
  return { book, file, bytes };
});
if (new Set(verified.map(entry => entry.file)).size !== verified.length) throw new Error('Duplicate cover filename');
for (const { book, file, bytes } of verified) {
  fs.writeFileSync(path.join(books, 'covers', file), bytes);
  book.coverFile = file;
}
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2));
console.log(`Applied ${verified.length} verified book covers`);

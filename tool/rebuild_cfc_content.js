// Re-fetch into an isolated directory. This command never publishes content.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { MARKER, contains } = require('./lib/content_stage');
const { bookDirectory, readJson } = require('./lib/book_records');

const [part, stageArg, baselineArg] = process.argv.slice(2);
if (!['articles', 'books'].includes(part) || !stageArg || !baselineArg) {
  throw new Error('Usage: node tool/rebuild_cfc_content.js articles|books <new-stage> <published-releases>');
}
const repository = path.resolve(__dirname, '..');
const stage = path.resolve(stageArg);
const baseline = path.resolve(baselineArg);
if (contains(repository, stage) || contains(stage, repository) || contains(baseline, stage) || contains(stage, baseline)) {
  throw new Error('The stage must be separate from the repository and published content');
}
if (fs.existsSync(stage)) throw new Error('The stage directory must not already exist');
if (!fs.existsSync(path.join(baseline, 'manifest.json'))) throw new Error('Published releases directory is invalid');
fs.mkdirSync(stage, { recursive: true });

const revision = spawnSync('git', ['-C', baseline, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
const marker = { kind: 'cfc-content-rebuild', part, baseline,
  baselineRevision: revision.status === 0 ? revision.stdout.trim() : null, imageBookIds: [] };
if (part === 'articles') marker.articleFormat = 2;
function resumeFrom(seedArg) {
  if (!seedArg) return null;
  const seed = path.resolve(seedArg);
  const previous = readJson(path.join(seed, MARKER));
  if (!marker.baselineRevision || previous.baselineRevision !== marker.baselineRevision || previous.part !== part) {
    throw new Error('Resume artifact does not match the published revision');
  }
  if (part === 'articles' && previous.articleFormat !== marker.articleFormat) {
    throw new Error('Resume artifact uses an older article parser');
  }
  return seed;
}
if (part === 'books') {
  const publishedBooks = path.join(baseline, 'books');
  const catalog = readJson(path.join(publishedBooks, 'catalog.json'), false);
  const scannedTranscripts = new Set(Object.keys(require('./cfc_scanned_transcripts.json').books));
  for (const book of catalog.filter(entry => entry.lang === 'ta')) {
    const dir = bookDirectory(publishedBooks, book);
    const toc = readJson(path.join(dir, 'toc.json'), false);
    const first = readJson(path.join(dir, 'chapters', `${toc.chapters[0].chapterIndex}.json`), false);
    if (scannedTranscripts.has(book.id) || first.some(line => line.contentType === 'img')) marker.imageBookIds.push(book.id);
  }
  const booksDir = path.join(stage, 'releases', 'books');
  const seed = resumeFrom(process.env.CFC_RESUME_BOOKS);
  if (seed) fs.cpSync(path.join(seed, 'releases', 'books'), booksDir, { recursive: true });
  else {
    fs.mkdirSync(booksDir, { recursive: true });
    fs.copyFileSync(path.join(publishedBooks, 'catalog.json'), path.join(booksDir, 'catalog.json'));
    fs.cpSync(path.join(publishedBooks, 'covers'), path.join(booksDir, 'covers'), { recursive: true });
  }
  const appCatalog = path.join(stage, 'apps', 'mobile', 'assets', 'books', 'catalog.json');
  fs.mkdirSync(path.dirname(appCatalog), { recursive: true });
  fs.copyFileSync(path.join(publishedBooks, 'catalog.json'), appCatalog);
}
fs.mkdirSync(path.join(stage, 'releases'), { recursive: true });
fs.copyFileSync(path.join(baseline, 'book_names.json'), path.join(stage, 'releases', 'book_names.json'));
fs.writeFileSync(path.join(stage, MARKER), JSON.stringify(marker, null, 2));

function run(script, ...args) {
  console.log(`Running ${script}`);
  const result = spawnSync(process.execPath, [path.join(repository, 'tool', script), ...args], {
    cwd: repository, stdio: 'inherit', env: { ...process.env, CFC_STAGE_ROOT: stage },
  });
  if (result.error || result.status !== 0) {
    throw result.error || new Error(`${script} failed with status ${result.status}`);
  }
}

if (part === 'articles') {
  const seed = resumeFrom(process.env.CFC_RESUME_ARTICLES);
  if (seed) {
    fs.mkdirSync(path.join(stage, 'releases'), { recursive: true });
    fs.cpSync(path.join(seed, 'releases', 'articles'), path.join(stage, 'releases', 'articles'), { recursive: true });
  }
  run('rebuild_cfc_article_overrides.js', baseline);
  run('normalize_staged_articles.js');
  run('sync_cfc_articles.js', `--rebuild-from=${path.join(baseline, 'articles')}`);
  run('preprocess_scripture_tags.js', '--articles');
} else {
  run('scrape_and_publish_languages.js');
  run('scrape_tamil_book.js');
  run('scrape_tamil_image_books.js');
  run('restore_scanned_transcripts.js');
  run('normalize_staged_book_navigation.js');
  run('clean_staged_book_sources.js');
  if (process.env.CFC_COVER_ARTIFACT) run('apply_refetched_book_covers.js', process.env.CFC_COVER_ARTIFACT);
  run('preserve_staged_book_metadata.js');
  run('verify_cfc_rebuild.js', '--sources-only');
  run('preprocess_scripture_tags.js', '--books');
  run('build_book_packages_from_json.js');
  fs.copyFileSync(path.join(stage, 'releases', 'books', 'catalog.json'),
    path.join(stage, 'apps', 'mobile', 'assets', 'books', 'catalog.json'));
}
run('verify_cfc_rebuild.js');

// Re-fetch source covers into a new isolated directory. This never publishes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { getBytes } = require('./lib/http_bytes');
const { decodeUtf8 } = require('./lib/utf8_stream');
const { findPublishedBook } = require('./lib/published_book');
const { imageDimensions } = require('./lib/book_covers');
const { COVER_SOURCES } = require('./lib/book_cover_sources');
const { contains } = require('./lib/content_stage');
const { readJson } = require('./lib/book_records');

const [baselineArg, outputArg] = process.argv.slice(2);
if (!baselineArg || !outputArg) throw new Error('Usage: node tool/refetch_cfc_book_covers.js <published-releases> <new-output>');
const baseline = path.resolve(baselineArg);
const output = path.resolve(outputArg);
const repo = path.resolve(__dirname, '..');
if (fs.existsSync(output) || contains(repo, output) || contains(output, repo)
  || contains(baseline, output) || contains(output, baseline)) throw new Error('Output must be a new isolated directory');
const catalog = readJson(path.join(baseline, 'books', 'catalog.json'), false);
const hosts = { en: 'cfcindia.com', hi: 'hindi.cfcindia.com', te: 'telugu.cfcindia.com',
  kn: 'kannada.cfcindia.com', ml: 'malayalam.cfcindia.com', de: 'deutsch.cfcindia.com', ta: 'tamil.cfcindia.com' };
const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChristianAppBookPipeline/1.0' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const slug = value => value.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '_').replace(/^-+|-+$/g, '');
fs.mkdirSync(path.join(output, 'covers'), { recursive: true });

async function main() {
  const results = [], errors = [];
  for (const lang of new Set(catalog.map(book => book.lang))) {
    if (!hosts[lang]) throw new Error(`Unknown language ${lang}`);
    const origin = `https://${hosts[lang]}`;
    const html = decodeUtf8(await getBytes(`${origin}/books`, { headers }), { allowReplacement: true });
    const published = catalog.filter(book => book.lang === lang);
    const found = new Map();
    for (const chunk of html.split(/class=["'][^"']*single-book-item[^"']*["']/).slice(1)) {
      const titleMatch = chunk.match(/<h6 class=["']book-title["']>\s*<a\s+([^>]+)>([\s\S]*?)<\/a>/i);
      const href = titleMatch?.[1].match(/href=["']([^"']+)["']/i)?.[1];
      const cover = chunk.match(/<figure class=["']book-thumbnail["']>\s*<img\s+[^>]*src=["']([^"']+)["']/i)?.[1];
      if (!href) continue;
      const title = titleMatch[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      const url = new URL(href, origin);
      const candidate = lang === 'en' ? slug(title) : `${lang}_${slug(url.pathname.split('/').filter(Boolean).at(-1).replace(/-[0-9]+$/, ''))}`;
      const match = findPublishedBook(published, candidate, title);
      if (match && cover) found.set(match.id, new URL(cover, origin).href);
    }
    for (let i = 0; i < published.length; i += 4) {
      await Promise.all(published.slice(i, i + 4).map(async book => {
        try {
          if (!book.coverFile || path.basename(book.coverFile) !== book.coverFile) throw new Error('Invalid cover filename');
          const override = COVER_SOURCES[book.id] || {};
          const url = override.url || found.get(book.id);
          const file = override.file || book.coverFile;
          if (path.basename(file) !== file) throw new Error('Invalid output filename');
          if (!url) throw new Error('Source cover URL missing');
          let bytes;
          const candidates = [...new Set([url, url.replace('//tamil.cfcindia.com/', '//www.cfcindia.org/')])];
          for (const candidate of candidates) {
            try { bytes = await getBytes(candidate, { headers }); break; } catch (error) {
              if (candidate === candidates.at(-1)) throw error;
            }
          }
          const dimensions = imageDimensions(bytes);
          if (!dimensions || dimensions.width < 50 || dimensions.height < 50) throw new Error('Invalid image');
          const previousPath = path.join(baseline, 'books', 'covers', book.coverFile);
          const previous = fs.existsSync(previousPath) ? fs.readFileSync(previousPath) : null;
          const oldDimensions = previous && imageDimensions(previous);
          if (!override.allowSmaller && oldDimensions && (dimensions.width < oldDimensions.width * 0.8 || dimensions.height < oldDimensions.height * 0.8)) {
            throw new Error(`Source cover smaller than published: ${dimensions.width}x${dimensions.height} vs ${oldDimensions.width}x${oldDimensions.height}`);
          }
          fs.writeFileSync(path.join(output, 'covers', file), bytes);
          results.push({ id: book.id, file, url, sha256: sha(bytes), ...dimensions,
            unchanged: !!previous && sha(bytes) === sha(previous) });
        } catch (error) { errors.push({ id: book.id, error: error.message }); }
      }));
    }
    console.log(`Checked ${lang} covers`);
  }
  const report = { checked: results.length, changed: results.filter(result => !result.unchanged).length, results, errors };
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`Refetched ${results.length} covers; ${errors.length} issues`);
  if (errors.length || results.length !== catalog.length) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });

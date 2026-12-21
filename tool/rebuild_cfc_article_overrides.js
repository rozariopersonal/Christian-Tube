const fs = require('node:fs');
const path = require('node:path');
const overrides = require('./cfc_article_source_overrides.json');
const { createPacedFetcher } = require('./lib/cfc_paced_http');
const { buildOverrideArticle } = require('./lib/article_source_override');
const { retainedText } = require('./lib/content_comparison');

const baseline = process.argv[2];
const stage = process.env.CFC_STAGE_ROOT;
if (!baseline || !stage) throw new Error('A published baseline and isolated stage are required');
const fetch = createPacedFetcher();

async function main() {
  for (const [key, source] of Object.entries(overrides)) {
    const target = path.join(stage, 'releases', 'articles', key + '.json');
    if (fs.existsSync(target)) continue;
    const previous = JSON.parse(fs.readFileSync(path.join(baseline, 'articles', key + '.json'), 'utf8'));
    const html = await fetch(source.url);
    const article = buildOverrideArticle(key, source, previous, html);
    const text = item => item.lines.map(line => typeof line === 'string' ? line : line.text).join('\n');
    if (!article.sourceUnavailable && text(previous).length > 200 && retainedText(text(previous), text(article)) < 0.75) {
      throw new Error('Source does not retain published text: ' + key);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(article, null, 2));
    console.log('Rebuilt source override: ' + key);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

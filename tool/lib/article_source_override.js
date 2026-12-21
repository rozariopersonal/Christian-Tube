const { extractArticleBody, articleBlocks } = require('./article_body');
const { correctArticleText } = require('./article_text_corrections');
const { validateArticleContent } = require('./article_content');

const unavailableNotice = 'ഈ ലേഖനത്തിന്റെ മലയാളം ഉള്ളടക്കം പ്രസാധകന്റെ സൈറ്റിൽ നിലവിൽ ലഭ്യമല്ല.';

/** Build a stable published ID from a verified source URL when the site's grid dates have moved. */
function buildOverrideArticle(key, source, previous, html) {
  const [lang, id] = key.split('/');
  if (!/^[a-z]{2,3}\/\d{4}_\d{2}_\d{2}$/.test(key) || previous.id !== id) {
    throw new Error('Invalid published article ID: ' + key);
  }
  const blocks = articleBlocks(extractArticleBody(html));
  const title = source.title;
  if (source.sourceUnavailable && !blocks.length) {
    if (key !== 'ml/2014_01_04' || !source.referenceUrl) throw new Error('Unreviewed missing source: ' + key);
    return {
      id, title, date: previous.date, author: '', sourceUnavailable: true,
      sourceUrl: source.url, referenceUrl: source.referenceUrl,
      lines: [{ line: 1, text: title, isHeading: true, headingLevel: 1 },
        { line: 2, text: unavailableNotice, isHeading: false }],
    };
  }
  const lines = [{ line: 1, text: title, isHeading: true, headingLevel: 1 }];
  for (const block of blocks) {
    lines.push({ line: lines.length + 1, text: correctArticleText(key, block.text),
      isHeading: block.isHeading, ...(block.isHeading ? { headingLevel: 2 } : {}) });
  }
  validateArticleContent(title, lines);
  return { id, title, date: previous.date, author: previous.author || 'Zac Poonen', lines,
    ...(source.titleInferred ? { titleInferred: true } : {}) };
}

module.exports = { buildOverrideArticle, unavailableNotice };

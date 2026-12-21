const test = require('node:test');
const assert = require('node:assert/strict');
const { correctArticleText } = require('../lib/article_text_corrections');
const { buildOverrideArticle, unavailableNotice } = require('../lib/article_source_override');
const { articleAuthor } = require('../lib/article_content');
const overrides = require('../cfc_article_source_overrides.json');

test('repairs the documented German source damage without changing other text', () => {
  assert.equal(correctArticleText('de/2006_01_21', 'B\uFFFDcher \uFFFDber die \uFFFDthiopier'), 'Bücher über die Äthiopier');
  assert.equal(correctArticleText('de/2006_01_22', 'B\uFFFDcher'), 'B\uFFFDcher');
});

test('preserves published IDs and flags inferred titles', () => {
  const article = buildOverrideArticle('fr/2020_04_26', { title: 'La joie', titleInferred: true },
    { id: '2020_04_26', date: '2020-04-26', author: 'Author' },
    '<div class="article-body"><p>First paragraph.</p></div>');
  assert.equal(article.id, '2020_04_26');
  assert.equal(article.titleInferred, true);
  assert.equal(article.lines[1].text, 'First paragraph.');
});

test('only the documented empty source receives an availability notice', () => {
  const source = overrides['ml/2014_01_04'];
  const article = buildOverrideArticle('ml/2014_01_04', source, { id: '2014_01_04', date: '2014-01-04' },
    '<div class="field-name-body"><div class="field-item"></div></div>');
  assert.equal(article.sourceUnavailable, true);
  assert.equal(article.lines[1].text, unavailableNotice);
  assert.equal(article.author, '');
  assert.equal(articleAuthor(article), '');
  assert.equal(articleAuthor({}), 'Zac Poonen');
  assert.throws(() => buildOverrideArticle('ml/2014_01_05', source,
    { id: '2014_01_05', date: '2014-01-05' }, '<div class="field-name-body"></div>'), /Unreviewed/);
});

test('source overrides use HTTPS and valid published identifiers', () => {
  for (const [key, source] of Object.entries(overrides)) {
    assert.match(key, /^[a-z]{2,3}\/\d{4}_\d{2}_\d{2}$/);
    assert.equal(new URL(source.url).protocol, 'https:');
    assert.ok(source.title);
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractArticleBody, articleBlocks, decodeEntities } = require('../lib/article_body');
const { titleDistance } = require('../lib/article_match');

test('extracts only the article body and retains headings, list items and inline text', () => {
  const html = '<div class="field-name-body"><div class="field-label">Label</div>'
    + '<div class="field-items"><div property="schema:articleBody">'
    + '<h4>தலைப்பு</h4><li>First <em>தமிழ்</em></li><li>Second &amp; &#x0B85;</li>'
    + '<p>Final<br>line</p><aside>Navigation</aside></div></div></div><p>Outside</p>';
  assert.deepEqual(articleBlocks(extractArticleBody(html)), [
    { text: 'தலைப்பு', isHeading: true }, { text: 'First தமிழ்', isHeading: false },
    { text: 'Second & அ', isHeading: false }, { text: 'Final', isHeading: false },
    { text: 'line', isHeading: false },
  ]);
  assert.equal(decodeEntities('&amp;oelim;uvres'), 'œuvres');
  assert.equal(decodeEntities('&hellip; &oelim;uvres &#8226; &#259;'), '… œuvres • ă');
  assert.equal(decodeEntities('&quot;x&quot; &#39;'), '"x" \'');
});

test('keeps nested article divs and rejects incomplete wrappers', () => {
  assert.deepEqual(articleBlocks(extractArticleBody('<div class="article-body"><div><p>Text</p></div></div>')),
    [{ text: 'Text', isHeading: false }]);
  assert.equal(extractArticleBody('<div class="field-name-body"><p>Incomplete</p>'), '');
  assert.equal(titleDistance('தமிழ்', 'தமிழ்'), 0);
  assert.equal(titleDistance('abc', 'axc'), 1);
});

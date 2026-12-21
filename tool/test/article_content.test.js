const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeUtf8 } = require('../lib/utf8_stream');
const { validateArticleContent } = require('../lib/article_content');

test('allows source page chrome to be decoded while rejecting damaged article text', () => {
  assert.equal(decodeUtf8(Buffer.from('page \uFFFD'), { allowReplacement: true }), 'page \uFFFD');
  assert.doesNotThrow(() => validateArticleContent('Title', ['Title', 'தமிழ்']));
  assert.throws(() => validateArticleContent('Title', ['Title', 'தமிழ்\uFFFD']), /replacement/);
  assert.throws(() => validateArticleContent('Title', ['Title']), /missing/);
});

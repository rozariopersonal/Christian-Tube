const test = require('node:test');
const assert = require('node:assert/strict');
const { plainText, retainedText } = require('../lib/content_comparison');

test('compares scripture tags and whitespace as their visible text', () => {
  assert.equal(plainText('[ref:1.1.1|Genesis 1:1]  text'), 'genesis1:1text');
  assert.equal(retainedText('Read [ref:1.1.1|Genesis 1:1]', 'Read Genesis 1:1'), 1);
});

test('ignores replacement markers and detects missing passages', () => {
  assert.equal(retainedText('தமிழ்\uFFFD மொழி', 'தமிழ் மொழி'), 1);
  assert.ok(retainedText('First complete paragraph and second complete paragraph', 'First complete paragraph') < 0.8);
});

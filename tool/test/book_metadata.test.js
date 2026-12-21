const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeBookMetadata } = require('../lib/book_metadata');

test('keeps published authorship and categories with rebuilt asset metadata', () => {
  const published = { id: 'a', lang: 'ta', author: 'Author', categories: ['Study'], coverFile: 'old.jpg' };
  const rebuilt = { id: 'a', lang: 'ta', author: 'Default', categories: [], coverFile: 'new.png', totalPages: 12 };
  const result = mergeBookMetadata(published, rebuilt);
  assert.equal(result.author, 'Author');
  assert.deepEqual(result.categories, ['Study']);
  assert.equal(result.coverFile, 'new.png');
  assert.equal(result.totalPages, 12);
  assert.throws(() => mergeBookMetadata(published, { ...rebuilt, id: 'b' }), /identity/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { findPublishedBook, normalizedTitle } = require('../lib/published_book');

test('retains a published ID using the title when a source slug changes', () => {
  const book = { id: 'en_old', title: 'A Good—Foundation' };
  assert.equal(findPublishedBook([book], 'en_new', 'A good foundation'), book);
  assert.equal(normalizedTitle('தமிழ்!'), normalizedTitle('தமிழ்'));
});

test('prefers exact IDs and rejects ambiguous titles', () => {
  const books = [{ id: 'a', title: 'Same' }, { id: 'b', title: 'Same' }];
  assert.equal(findPublishedBook(books, 'b', 'Same'), books[1]);
  assert.throws(() => findPublishedBook(books, 'c', 'Same'), /Ambiguous/);
  assert.equal(findPublishedBook(books, 'c', 'Unknown'), undefined);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { rebuildEnglishFeed } = require('../lib/article_feed');

test('rebuilds the complete feed and rolls back invalid input', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE wftw_verses (article_id TEXT PRIMARY KEY, date_ms INTEGER, year INTEGER, book_number INTEGER, chapter INTEGER, start_verse INTEGER, end_verse INTEGER, article_title TEXT, fallback_excerpt TEXT)');
    const articles = [{ id: '2020_01_01', date: '2020-01-01', title: 'Title', lines: ['Title', 'Body'] }];
    rebuildEnglishFeed(db, articles, () => null);
    assert.equal(db.prepare('SELECT fallback_excerpt FROM wftw_verses').get().fallback_excerpt, 'Body');
    assert.throws(() => rebuildEnglishFeed(db, [{ ...articles[0], date: 'invalid' }], () => null));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wftw_verses').get().n, 1);
  } finally { db.close(); }
});

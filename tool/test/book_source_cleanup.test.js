const test = require('node:test');
const assert = require('node:assert/strict');
const { stripSiteFooter, splitNumberedBooklet } = require('../lib/book_source_cleanup');

test('removes only a recognized publisher footer', () => {
  const body = { type: 'p', text: 'Body' };
  const share = { type: 'h3', text: 'Share' };
  const church = { type: 'h3', text: 'CHRISTIAN FELLOWSHIP CHURCH' };
  const unchanged = [body, share];
  assert.equal(stripSiteFooter(unchanged), unchanged);
  assert.deepEqual(stripSiteFooter([body, share, church, body]), [body]);
});

test('splits a complete numbered booklet and rejects missing entries', () => {
  const lines = [{ text: 'Title' }, ...Array.from({ length: 50 }, (_, index) => ({ text: `${index + 1}. Item` }))];
  const groups = splitNumberedBooklet(lines);
  assert.equal(groups.length, 51);
  assert.equal(groups[50].title, '50. Item');
  assert.throws(() => splitNumberedBooklet(lines.slice(0, -1)), /Incomplete/);
  assert.throws(() => splitNumberedBooklet([lines[0], lines[2]]), /numbering/);
});

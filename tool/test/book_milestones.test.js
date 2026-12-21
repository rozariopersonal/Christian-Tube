const test = require('node:test');
const assert = require('node:assert/strict');
const { orderedMilestones, repeatedChapterRatio } = require('../lib/book_milestones');

test('ignores navigation markers, repeated entries and backwards links', () => {
  const entries = [
    { title: 'One', spineIndex: 2 }, { title: 'One again', spineIndex: 2 },
    { title: 'Two', spineIndex: 5 }, { title: 'Earlier', spineIndex: 3 },
    { title: 'Start of Content', spineIndex: 1 }, { title: 'Three', spineIndex: 8 },
  ];
  assert.deepEqual(orderedMilestones(entries).map(entry => entry.title), ['One', 'Two', 'Three']);
});

test('measures exact repeated long paragraphs before removing a chapter', () => {
  const known = 'a'.repeat(100), unique = 'b'.repeat(100);
  assert.equal(repeatedChapterRatio([{ text: known }], [{ text: known }, { text: unique }]), 0.5);
  assert.equal(repeatedChapterRatio([], [{ text: 'short' }]), 0);
});

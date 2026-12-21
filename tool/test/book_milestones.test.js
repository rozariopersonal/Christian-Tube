const test = require('node:test');
const assert = require('node:assert/strict');
const { orderedMilestones, repeatedChapterRatio, duplicateChapter } = require('../lib/book_milestones');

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

test('only removes chapters with matching titles and complete line sequences', () => {
  const chapter = { title: 'Prayer', lines: [{ text: 'First', contentType: 'p' }] };
  assert.ok(duplicateChapter(chapter, { ...chapter, title: ' prayer ' }));
  assert.equal(duplicateChapter(chapter, { ...chapter, title: 'Other' }), false);
  assert.equal(duplicateChapter(chapter, { ...chapter, lines: [{ text: 'Other', contentType: 'p' }] }), false);
  assert.equal(duplicateChapter({ title: 'Empty', lines: [] }, { title: 'Empty', lines: [] }), false);
});

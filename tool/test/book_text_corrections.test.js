const test = require('node:test');
const assert = require('node:assert/strict');
const { correctBookText } = require('../lib/book_text_corrections');

test('restores the documented publisher typo only for the affected book', () => {
  const damaged = 'எனக்கு நினை\uFFFDட்டியது.';
  assert.equal(correctBookText('ta_humble_women_can_excel', damaged), 'எனக்கு நினைப்பூட்டியது.');
  assert.equal(correctBookText('another_book', damaged), damaged);
  assert.equal(correctBookText('ta_humble_women_can_excel', 'other\uFFFD'), 'other\uFFFD');
});

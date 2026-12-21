// The publisher's EPUB chapter contains a literal replacement character. The
// restored spelling is attested in its Tamil article 2015_03_29.
const corrections = new Map([
  ['ta_humble_women_can_excel', [['நினை\uFFFDட்டியது', 'நினைப்பூட்டியது']]],
]);

function correctBookText(bookId, text) {
  for (const [damaged, restored] of corrections.get(bookId) || []) {
    text = text.replaceAll(damaged, restored);
  }
  return text;
}

module.exports = { correctBookText };

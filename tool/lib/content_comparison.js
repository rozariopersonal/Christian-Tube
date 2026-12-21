function plainText(value) {
  return (value || '').normalize('NFC').toLowerCase()
    .replace(/\[ref:[^|\]]+\|([^\]]+)\]/g, '$1')
    .replace(/[\s\uFFFD]+/g, '');
}

/** Fraction of published text shingles present in the rebuilt text. */
function retainedText(published, rebuilt) {
  const before = plainText(published);
  const after = plainText(rebuilt);
  if (before.length < 8) return before === after ? 1 : 0;
  const shingles = new Set();
  for (let i = 0; i <= after.length - 8; i++) shingles.add(after.slice(i, i + 8));
  const original = new Set();
  for (let i = 0; i <= before.length - 8; i++) original.add(before.slice(i, i + 8));
  let matches = 0;
  for (const shingle of original) if (shingles.has(shingle)) matches++;
  return matches / original.size;
}

module.exports = { plainText, retainedText };

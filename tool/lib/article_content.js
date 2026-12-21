function validateArticleContent(title, lines) {
  if (!title || !Array.isArray(lines) || lines.length < 2) throw new Error('Article body is missing');
  const text = [title, ...lines.map(line => typeof line === 'string' ? line : line.text || '')];
  if (text.some(value => value.includes('\uFFFD'))) throw new Error('Article contains a Unicode replacement character');
}

module.exports = { validateArticleContent };

const { decodeEntities } = require('./article_body');
function validateArticleContent(title, lines) {
  if (!title || !Array.isArray(lines) || lines.length < 2) throw new Error('Article body is missing');
  const text = [title, ...lines.map(line => typeof line === 'string' ? line : line.text || '')];
  if (text.some(value => decodeEntities(value) !== value)) throw new Error('Article contains an encoded HTML entity');
  if (text.some(value => value.includes('\uFFFD'))) throw new Error('Article contains a Unicode replacement character');
}

function articleAuthor(article) {
  return article.sourceUnavailable ? '' : article.author || 'Zac Poonen';
}

module.exports = { validateArticleContent, articleAuthor };

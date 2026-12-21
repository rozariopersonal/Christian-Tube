function normalizedTitle(value) {
  return (value || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

/** Keep published IDs stable when a source URL or title changes. */
function findPublishedBook(books, candidateId, title) {
  const byId = books.find(book => book.id === candidateId);
  if (byId) return byId;
  const normalized = normalizedTitle(title);
  const matches = books.filter(book => normalizedTitle(book.title) === normalized);
  if (matches.length > 1) throw new Error(`Ambiguous published book title: ${title}`);
  return matches[0];
}

module.exports = { normalizedTitle, findPublishedBook };

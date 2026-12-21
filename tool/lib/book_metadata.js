/** Keep curated catalog metadata while accepting rebuilt asset and size fields. */
function mergeBookMetadata(published, rebuilt) {
  if (published.id !== rebuilt.id || published.lang !== rebuilt.lang) throw new Error('Book identity changed');
  return { ...published, coverFile: rebuilt.coverFile, totalPages: rebuilt.totalPages,
    totalLines: rebuilt.totalLines, downloadSizeFormatted: rebuilt.downloadSizeFormatted };
}

module.exports = { mergeBookMetadata };

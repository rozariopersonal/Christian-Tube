/** Rebuild the English feed from the final article JSON, including resumed runs. */
function rebuildEnglishFeed(db, articles, extractScripture) {
  const insert = db.prepare(`INSERT INTO wftw_verses
    (article_id, date_ms, year, book_number, chapter, start_verse, end_verse, article_title, fallback_excerpt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  db.exec('BEGIN; DELETE FROM wftw_verses;');
  try {
    for (const article of articles) {
      const date = new Date(`${article.date}T00:00:00Z`);
      if (!Number.isFinite(date.getTime())) throw new Error(`Invalid date for ${article.id}`);
      const text = article.lines.slice(0, 3).map(line => typeof line === 'string' ? line : line.text || '').join(' ');
      const scripture = extractScripture(text);
      const excerpt = typeof article.lines[1] === 'string' ? article.lines[1] : article.lines[1]?.text;
      const fallback = !scripture && excerpt ? excerpt.slice(0, 150) + (excerpt.length > 150 ? '...' : '') : null;
      insert.run(article.id, date.getTime(), date.getUTCFullYear(), scripture?.book_number ?? null,
        scripture?.chapter ?? null, scripture?.start_verse ?? null, scripture?.end_verse ?? null,
        article.title, fallback);
    }
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

module.exports = { rebuildEnglishFeed };

const fs = require('node:fs');
const path = require('node:path');
const { normalizedTitle } = require('./published_book');
const { decodeEntities } = require('./article_body');

function titleDistance(a, b) {
  const left = [...a], right = [...b];
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 0; i < left.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < right.length; j++) {
      next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (left[i] === right[j] ? 0 : 1)));
    }
    row = next;
  }
  return row[right.length];
}

/** Dates can be shared by multiple source articles. Match the published title too. */
function matchesPublishedArticle(directory, id, title) {
  if (!/^[0-9]{4}_[0-9]{2}_[0-9]{2}$/.test(id)) return false;
  const file = path.join(directory, `${id}.json`);
  if (!fs.existsSync(file)) return false;
  const previous = JSON.parse(fs.readFileSync(file, 'utf8'));
  const old = normalizedTitle(decodeEntities(previous.title));
  const current = normalizedTitle(decodeEntities(title));
  if (old === current) return true;
  if (!previous.title.includes('\uFFFD')) return false;
  return titleDistance(old, current) <= Math.max(2, Math.floor([...current].length * 0.08));
}

module.exports = { matchesPublishedArticle, titleDistance };

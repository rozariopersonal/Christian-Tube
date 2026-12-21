// Extract the Drupal article body without including navigation or sidebars.
function divContents(html, opening) {
  if (!opening) return null;
  const start = opening.index + opening[0].length;
  const tags = /<\/?div\b[^>]*>/gi;
  tags.lastIndex = start;
  let depth = 1, tag;
  while ((tag = tags.exec(html))) {
    depth += /^<\//.test(tag[0]) ? -1 : 1;
    if (!depth) return html.slice(start, tag.index);
  }
  return null;
}

function extractArticleBody(html) {
  const article = html.match(/<div\b[^>]*class=["'][^"']*\barticle-body\b[^"']*["'][^>]*>/i);
  if (article) return divContents(html, article) || '';
  const field = html.match(/<div\b[^>]*class=["'][^"']*\bfield-name-body\b[^"']*["'][^>]*>/i);
  if (field) {
    const region = divContents(html, field);
    if (!region) return '';
    const item = region.match(/<div\b[^>]*(?:property=["'][^"']*schema:articleBody[^"']*["']|class=["'][^"']*\bfield-item\b[^"']*["'])[^>]*>/i);
    return item ? divContents(region, item) || '' : region;
  }
  return (html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).join('');
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', bull: '•', oelig: 'œ', oelim: 'œ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–' };
function decodeEntities(text) {
  const decode = value => value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== '#') return entities[name.toLowerCase()] ?? match;
    const value = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
      ? String.fromCodePoint(value) : match;
  });
  let result = text;
  for (let pass = 0; pass < 3; pass++) {
    const next = decode(result);
    if (next === result) break;
    result = next;
  }
  return result;
}

/** Preserve paragraphs, list items, headings and line breaks in source order. */
function articleBlocks(html) {
  const blocks = [];
  const tokens = html.match(/<[^>]*>|[^<]+/g) || [];
  let text = '', heading = false, ignored = 0;
  const flush = () => {
    const clean = decodeEntities(text).replace(/\s+/g, ' ').trim();
    if (clean) blocks.push({ text: clean, isHeading: heading });
    text = '';
  };
  for (const token of tokens) {
    if (token[0] !== '<') { if (!ignored) text += token; continue; }
    const tag = token.match(/^<(\/?)([a-z0-9]+)/i);
    if (!tag) continue;
    const closing = !!tag[1], name = tag[2].toLowerCase();
    if (['script', 'style', 'nav', 'footer', 'aside', 'form'].includes(name)) {
      if (closing) ignored = Math.max(0, ignored - 1);
      else if (!token.endsWith('/>')) ignored++;
      continue;
    }
    if (ignored) continue;
    if (['p', 'li', 'div', 'blockquote', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(name)) {
      flush();
      if (/^h[1-6]$/.test(name)) heading = !closing;
      else if (!closing && name !== 'br') heading = false;
    }
  }
  flush();
  return blocks;
}

module.exports = { extractArticleBody, articleBlocks, decodeEntities };

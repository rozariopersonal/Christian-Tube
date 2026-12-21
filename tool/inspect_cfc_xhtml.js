// Report markup structure for published CFC book sources without printing book text.
const { getBytes } = require('./lib/http_bytes');
const { decodeUtf8 } = require('./lib/utf8_stream');
const samples = {
  ta_a_good_family: 'https://www.cfcindia.org/resources/ta/books/epub/a-good-family/epub/EPUB/xhtml/epubpuvie/OEBPS/abf-p9.xhtml',
  ta_nuggets_of_pearls: 'https://www.cfcindia.org/resources/ta/books/epub/nuggets-of-pearls/epub/EPUB/xhtml/epubfmmro/OEBPS/mkl-p5.xhtml',
};

async function main() {
  const url = samples[process.argv[2]];
  if (!url) throw new Error('Unknown sample');
  const bytes = await getBytes(url, { headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChristianAppBookPipeline/1.0',
  } });
  const html = decodeUtf8(bytes, { allowReplacement: true });
  const tags = {};
  for (const match of html.matchAll(/<([a-z][\w:-]*)\b/gi)) {
    const tag = match[1].toLowerCase();
    tags[tag] = (tags[tag] || 0) + 1;
  }
  console.log(JSON.stringify({ bytes: bytes.length, tags, challenge: /just a moment|cf-chl-/i.test(html),
    bodyStructure: (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '')
      .replace(/>([^<]+)</g, '>…<').slice(0, 1800) }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });

// Read-only source availability check for the GitHub-hosted content runner.
const https = require('node:https');
const { readUtf8Stream } = require('./lib/utf8_stream');
const languages = require('./cfc_languages.json').languages;

const sources = [
  ['English monthly index', 'https://cfcindia.com/wftw?y=2019&m=4', /wftw-home-excerpts/],
  ['Tamil monthly index', 'https://tamil.cfcindia.com/wftw?y=2019&m=4', /wftw-home-excerpts/],
  ['Tamil recent index', 'https://tamil.cfcindia.com/wftw?y=2026&m=12', /wftw-home-excerpts/],
  ...['en', 'ta', 'hi', 'te', 'kn', 'ml', 'de'].map(code => [
    `${code} book catalog`, `${languages.find(language => language.code === code).base}/books`, /single-book-item/,
  ]),
];

function getSource(url, redirects = 0, book = false) {
  return new Promise((resolve, reject) => {
    const headers = book ? { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChristianAppBookPipeline/1.0' } : {};
    const request = https.get(url, { timeout: 30000, headers }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        if (redirects >= 5) return reject(new Error('Too many redirects'));
        return resolve(getSource(new URL(response.headers.location, url).href, redirects + 1, book));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode}`));
      }
      readUtf8Stream(response).then(resolve, reject);
    });
    request.on('timeout', () => request.destroy(new Error('Request timed out')));
    request.on('error', reject);
  });
}

async function main() {
  for (const [name, url, marker] of sources) {
    try {
      const html = await getSource(url, 0, name.includes('book catalog'));
      if (!marker.test(html)) throw new Error('Expected content marker missing');
      console.log(`${name} OK (${Buffer.byteLength(html)} bytes)`);
      if (name === 'Tamil monthly index') {
        const article = html.match(/<a href="(https?:\/\/[^\"]+\/wftw\/[^\"]+)"/i)?.[1];
        if (!article) throw new Error('No article link found in monthly index');
        const body = await getSource(article);
        if (!/field-name-body|article-body/.test(body)) throw new Error('Article body missing');
        console.log(`Tamil linked article OK (${Buffer.byteLength(body)} bytes)`);
      }
    } catch (error) {
      console.error(`${name} failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main();

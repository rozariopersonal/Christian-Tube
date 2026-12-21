// Read-only source availability check for the GitHub-hosted content runner.
const https = require('node:https');
const { readUtf8Stream } = require('./lib/utf8_stream');
const languages = require('./cfc_languages.json').languages;

const sources = [
  ['Tamil article', 'https://tamil.cfcindia.com/ta/wftw/consistent-denial-of-your-self-will-make-you-spiritual', /field-name-body|article-body/],
  ...['en', 'ta', 'hi', 'te', 'kn', 'ml', 'de'].map(code => [
    `${code} book catalog`, `${languages.find(language => language.code === code).base}/books`, /single-book-item/,
  ]),
];

function getSource(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { timeout: 30000 }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        if (redirects >= 5) return reject(new Error('Too many redirects'));
        return resolve(getSource(new URL(response.headers.location, url).href, redirects + 1));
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
      const html = await getSource(url);
      if (!marker.test(html)) throw new Error('Expected content marker missing');
      console.log(`${name} OK (${Buffer.byteLength(html)} bytes)`);
    } catch (error) {
      console.error(`${name} failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main();

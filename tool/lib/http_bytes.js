const http = require('node:http');
const https = require('node:https');

/** Read a complete HTTP response as bytes, following a bounded redirect chain. */
function getBytes(url, { timeout = 30000, headers = {}, redirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === 'https:' ? https : parsed.protocol === 'http:' ? http : null;
    if (!transport) return reject(new Error(`Unsupported protocol ${parsed.protocol}`));
    const request = transport.get(parsed, { timeout, headers }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        if (!redirects) return reject(new Error(`Too many redirects for ${url}`));
        return resolve(getBytes(new URL(response.headers.location, parsed).href, { timeout, headers, redirects: redirects - 1 }));
      }
      if (response.statusCode !== 200) {
        response.resume();
        const error = new Error(`HTTP ${response.statusCode} for ${url}`);
        error.status = response.statusCode;
        error.retryAfter = response.headers['retry-after'];
        return reject(error);
      }
      (async () => {
        const chunks = [];
        for await (const chunk of response) chunks.push(Buffer.from(chunk));
        return Buffer.concat(chunks);
      })().then(resolve, reject);
    });
    request.on('timeout', () => request.destroy(new Error(`Timeout for ${url}`)));
    request.on('error', reject);
  });
}

module.exports = { getBytes };

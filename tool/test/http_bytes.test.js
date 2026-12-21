const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { getBytes } = require('../lib/http_bytes');
const { decodeUtf8 } = require('../lib/utf8_stream');

test('reads split UTF-8, follows redirects, and rejects HTTP errors', async () => {
  const server = http.createServer((request, response) => {
    if (request.url === '/redirect') { response.writeHead(302, { location: '/text' }).end(); return; }
    if (request.url === '/text') {
      const bytes = Buffer.from('தமிழ்');
      for (const byte of bytes) response.write(Buffer.from([byte]));
      response.end();
      return;
    }
    response.writeHead(403).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal(decodeUtf8(await getBytes(`${base}/redirect`)), 'தமிழ்');
    await assert.rejects(getBytes(`${base}/redirect`, { redirects: 0 }), /Too many redirects/);
    await assert.rejects(getBytes(`${base}/denied`), /HTTP 403/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

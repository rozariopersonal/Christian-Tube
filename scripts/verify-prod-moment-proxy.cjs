const { createHmac, randomBytes } = require('node:crypto');

async function main() {
  const id = process.env.RENDER_PROD_V2_SERVICE_ID;
  const apiKey = process.env.RENDER_API_KEY;
  if (!id || !apiKey) throw new Error('Render credentials required');
  async function render(path) {
    const res = await fetch('https://api.render.com/v1/' + path, {
      headers: { Authorization: 'Bearer ' + apiKey },
    });
    if (!res.ok) throw new Error('Render request failed');
    return res.json();
  }
  if ((await render('services/' + id)).name !== 'christianapp-prod-v2') throw new Error('Unexpected service');
  const vars = {};
  let cursor;
  do {
    const page = await render('services/' + id + '/env-vars?limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    for (const row of page) vars[row.envVar.key] = row.envVar.value;
    cursor = page.length === 100 ? page.at(-1).cursor : null;
  } while (cursor);
  const key = Object.values(JSON.parse(vars.AUTH_JWT_KEYS)).at(-1);
  const scoped = createHmac('sha256', key).update('sermon-search-proxy-v1').digest();
  const message = 'mp1.' + (Math.floor(Date.now() / 1000) + 13 * 3600) + '.' + randomBytes(12).toString('base64url');
  const token = message + '.' + createHmac('sha256', scoped).update(message).digest('base64url');
  const url = 'https://christianapp-prod-v2.onrender.com/api/sermon-rag/query-data/' +
    encodeURIComponent(vars.SERMON_UPSTASH_VECTOR_NAMESPACE || 'video-chunks');
  async function query(bearer) {
    return fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'hebrews', topK: 3, includeMetadata: true, includeData: true, queryMode: 'HYBRID' }) });
  }
  const invalid = await query(token + 'x');
  if (invalid.status !== 401) throw new Error('Invalid token was not rejected');
  const response = await query(token);
  if (!response.ok) throw new Error('Proxy returned HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data.result) || !data.result.length) throw new Error('No Moment results');
  console.log('Production Moment proxy returned ' + data.result.length + ' results; invalid token rejected');
}
main().catch(error => { console.error('Moment verification failed:', error.message); process.exitCode = 1; });

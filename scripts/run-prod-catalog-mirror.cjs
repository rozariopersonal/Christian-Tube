const { spawnSync } = require('node:child_process');

async function api(path, method = 'GET', body) {
  const res = await fetch('https://api.render.com/v1/' + path, {
    method, headers: { Authorization: 'Bearer ' + process.env.RENDER_API_KEY, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error('Render HTTP ' + res.status);
  return res.json();
}
async function variables(id) {
  const result = {};
  let cursor;
  do {
    const rows = await api('services/' + id + '/env-vars?limit=100' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    for (const row of rows) result[row.envVar.key] = row.envVar.value;
    cursor = rows.length === 100 ? rows.at(-1).cursor : null;
  } while (cursor);
  return result;
}
async function main() {
  const a = process.env.RENDER_PROD_SERVICE_ID, b = process.env.RENDER_PROD_V2_SERVICE_ID;
  if (!process.env.RENDER_API_KEY || !a || !b || a === b) throw new Error('Distinct services required');
  const [source, target] = await Promise.all([api('services/' + a), api('services/' + b)]);
  if (source.name !== 'ChristianApp' || target.name !== 'christianapp-prod-v2') throw new Error('Unexpected services');
  const [s, t] = await Promise.all([variables(a), variables(b)]);
  if (process.env.CONFIGURE_NOTICES === 'true') {
    if (t.YOUTUBE_SYNC_ENABLED !== 'false' || !t.FIREBASE_SERVICE_ACCOUNT_JSON ||
        !t.UPSTASH_REDIS_REST_URL || !t.UPSTASH_REDIS_REST_TOKEN || !t.CACHE_PREFIX?.includes('prod_v2')) {
      throw new Error('V2 notification prerequisites missing');
    }
    await api('services/' + b + '/env-vars/PROD_V2_MIRROR_NOTICES_ENABLED', 'PUT',
      { key: 'PROD_V2_MIRROR_NOTICES_ENABLED', value: 'true' });
    console.log('Configured V2 mirror notifications');
    return;
  }
  if (process.env.CATALOG_MIRROR_INITIAL === 'true') {
    await require('./prod-v2-backup.cjs').createBackup(new URL(t.DATABASE_URL).hostname);
  }
  const result = spawnSync('python', ['services/youtube-processor/catalog_mirror.py'], {
    stdio: 'inherit',
    env: { ...process.env, SOURCE_DATABASE_URL: s.DATABASE_URL, PROD_V2_DATABASE_URL: t.DATABASE_URL,
      PROD_V2_REDIS_REST_URL: t.UPSTASH_REDIS_REST_URL,
      PROD_V2_REDIS_REST_TOKEN: t.UPSTASH_REDIS_REST_TOKEN, PROD_V2_CACHE_PREFIX: t.CACHE_PREFIX },
  });
  if (result.status !== 0) throw new Error('Catalog mirror failed');
}
main().catch(() => { console.error('Production catalog operation failed'); process.exitCode = 1; });

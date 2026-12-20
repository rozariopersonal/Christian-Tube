const { spawnSync } = require('node:child_process');

async function api(path) {
  const response = await fetch('https://api.render.com/v1/' + path, {
    headers: { Authorization: 'Bearer ' + process.env.RENDER_API_KEY },
  });
  if (!response.ok) throw new Error('Render API request failed');
  return response.json();
}

async function databaseUrl(id) {
  let cursor;
  do {
    const page = await api('services/' + id + '/env-vars?limit=100' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    const entry = page.find(row => row.envVar.key === 'DATABASE_URL');
    if (entry) return entry.envVar.value;
    cursor = page.length === 100 ? page.at(-1).cursor : null;
  } while (cursor);
  throw new Error('Database configuration unavailable');
}

async function main() {
  const { RENDER_API_KEY: key, RENDER_PROD_SERVICE_ID: sourceId,
    RENDER_PROD_V2_SERVICE_ID: targetId, LEGACY_SYNC_APPLY: apply } = process.env;
  if (!key || !sourceId || !targetId || sourceId === targetId) throw new Error('Distinct services required');
  const [source, target] = await Promise.all([api('services/' + sourceId), api('services/' + targetId)]);
  if (source.name !== 'ChristianApp' || target.name !== 'christianapp-prod-v2') throw new Error('Unexpected services');
  const [sourceUrl, targetUrl] = await Promise.all([databaseUrl(sourceId), databaseUrl(targetId)]);
  const a = new URL(sourceUrl), b = new URL(targetUrl);
  if (!['postgres:', 'postgresql:'].includes(a.protocol) ||
      !['postgres:', 'postgresql:'].includes(b.protocol) ||
      !/^ep-misty-queen-boz3phuo(?:-pooler)?\./.test(b.hostname) || a.hostname === b.hostname) {
    throw new Error('Unexpected database endpoints');
  }
  const result = spawnSync('python', ['scripts/legacy-user-sync.py',
    ...(apply === 'true' ? ['--apply'] : []),
    ...(process.env.LEGACY_SYNC_SCHEDULED === 'true' ? ['--require-initialized'] : [])], {
    stdio: 'inherit',
    env: { ...process.env, SOURCE_DATABASE_URL: sourceUrl, TARGET_DATABASE_URL: targetUrl },
  });
  if (result.status !== 0) throw new Error('Legacy sync failed');
}
main().catch(() => { console.error('Production legacy user sync failed'); process.exitCode = 1; });

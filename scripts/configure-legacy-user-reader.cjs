const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');

async function api(path, method = 'GET', body) {
  const response = await fetch('https://api.render.com/v1/' + path, {
    method, headers: { Authorization: 'Bearer ' + process.env.RENDER_API_KEY, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error('Render API request failed');
  return response.status === 204 ? null : response.json();
}
async function variables(id) {
  const result = {};
  let cursor;
  do {
    const page = await api('services/' + id + '/env-vars?limit=100' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    for (const row of page) result[row.envVar.key] = row.envVar.value;
    cursor = page.length === 100 ? page.at(-1).cursor : null;
  } while (cursor);
  return result;
}
async function main() {
  const { RENDER_API_KEY: key, RENDER_PROD_SERVICE_ID: sourceId,
    RENDER_PROD_V2_SERVICE_ID: targetId } = process.env;
  if (!key || !sourceId || !targetId || sourceId === targetId) throw new Error('Distinct services required');
  const [source, target] = await Promise.all([api('services/' + sourceId), api('services/' + targetId)]);
  if (source.name !== 'ChristianApp' || target.name !== 'christianapp-prod-v2') throw new Error('Unexpected services');
  const [s, t] = await Promise.all([variables(sourceId), variables(targetId)]);
  const legacy = new URL(s.DIRECT_URL || s.DATABASE_URL);
  const legacyPooled = new URL(s.DATABASE_URL);
  const targetUrl = new URL(t.DATABASE_URL);
  require('../deployment/prod-v2/validate-migration-url.cjs')
    .validateMigrationUrls(t.DATABASE_URL, t.DIRECT_URL, t.PROD_V2_DATABASE_USER);
  if (!['postgres:', 'postgresql:'].includes(legacy.protocol) ||
      legacy.hostname.replace('-pooler.', '.') !== legacyPooled.hostname.replace('-pooler.', '.') ||
      legacy.hostname.replace('-pooler.', '.') === targetUrl.hostname.replace('-pooler.', '.')) {
    throw new Error('Unexpected database endpoints');
  }
  const password = randomBytes(32).toString('hex');
  const result = spawnSync('python', ['scripts/configure-legacy-user-reader.py'], {
    stdio: 'inherit',
    env: { ...process.env, SOURCE_DATABASE_URL: legacy.toString(), LEGACY_READER_PASSWORD: password },
  });
  if (result.status !== 0) throw new Error('Reader setup failed');
  legacy.username = 'christian_prod_v2_legacy_reader';
  legacy.password = password;
  const check = spawnSync('python', ['-c',
    'import os,psycopg2; c=psycopg2.connect(os.environ["READER_URL"],connect_timeout=15); q=c.cursor(); q.execute("SELECT current_user, current_setting(\'transaction_read_only\')"); r=q.fetchone(); assert r == ("christian_prod_v2_legacy_reader","on"); q.execute(\'SELECT id FROM "User" LIMIT 1\'); c.close()'
  ], { stdio: 'ignore', env: { ...process.env, READER_URL: legacy.toString() } });
  if (check.status !== 0) throw new Error('Reader verification failed');
  for (const [name, value] of [
    ['LEGACY_USER_READ_DATABASE_URL', legacy.toString()],
    ['LEGACY_USER_LOGIN_REFRESH_ENABLED', 'true'],
  ]) {
    await api('services/' + targetId + '/env-vars/' + name, 'PUT', { key: name, value });
  }
  console.log('Configured and verified the V2 legacy reader');
}
main().catch(() => { console.error('Legacy reader configuration failed'); process.exitCode = 1; });

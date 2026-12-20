const { spawnSync } = require('node:child_process');
const path = require('node:path');

async function api(endpoint, method = 'GET', body) {
  const response = await fetch('https://api.render.com/v1/' + endpoint, {
    method,
    headers: { Authorization: 'Bearer ' + process.env.RENDER_API_KEY, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error('Render API returned HTTP ' + response.status);
  return response.json();
}
async function variables(id) {
  const result = {};
  let cursor;
  do {
    const page = await api('services/' + id + '/env-vars?limit=100' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    for (const row of page) result[row.envVar.key] = row.envVar.value;
    cursor = page.length === 100 ? page[page.length - 1].cursor : null;
  } while (cursor);
  return result;
}
async function main() {
  const { RENDER_API_KEY: key, RENDER_PROD_SERVICE_ID: sourceId,
    RENDER_PROD_V2_SERVICE_ID: targetId, PROD_V2_OPERATION: operation } = process.env;
  if (!key || !sourceId || !targetId || sourceId === targetId) throw new Error('Distinct Render services required');
  if (!['audit', 'apply'].includes(operation)) throw new Error('Invalid operation');
  const [sourceService, targetService] = await Promise.all([
    api('services/' + sourceId), api('services/' + targetId),
  ]);
  if (targetService.name !== 'christianapp-prod-v2' || sourceService.name !== 'ChristianApp') {
    throw new Error('Unexpected Render service names');
  }
  const [source, target] = await Promise.all([variables(sourceId), variables(targetId)]);
  const host = new URL(target.DATABASE_URL).hostname;
  const sourceHost = new URL(source.DATABASE_URL).hostname;
  if (!/^ep-misty-queen-boz3phuo(?:-pooler)?\./.test(host) || host === sourceHost) {
    throw new Error('Unexpected production database target');
  }
  const required = ['DATABASE_URL', 'DIRECT_URL', 'AUTH_JWT_KEYS', 'PROD_V2_MIGRATIONS_READY',
    'CACHE_PREFIX', 'YOUTUBE_SYNC_ENABLED', 'UPSTASH_VIDEO_VECTOR_READ_ONLY',
    'SERMON_UPSTASH_VECTOR_NAMESPACE'];
  const missing = required.filter(k => !target[k]);
  console.log('Required direct service variables missing: ' + (missing.join(', ') || 'none'));
  console.log('Firebase Admin configured: ' + Boolean(target.FIREBASE_SERVICE_ACCOUNT_JSON));
  console.log('Google client configuration present: ' + Boolean(target.GOOGLE_CLIENT_IDS || target.GOOGLE_CLIENT_ID));
  console.log('Legacy-only direct variable names: ' + (Object.keys(source).filter(k => !target[k]).sort().join(', ') || 'none'));
  const shared = ['AUDIO_COM_TOKEN', 'GITHUB_REPO', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_IDS',
    'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'UPSTASH_VECTOR_REST_URL',
    'UPSTASH_VECTOR_REST_TOKEN', 'GEMINI_API_KEY', 'GITHUB_FEEDBACK_TOKEN', 'YOUTUBE_API_KEY'];
  const copy = shared.filter(k => source[k] && !target[k]);
  console.log('Shared integration variables available from legacy: ' + (copy.join(', ') || 'none'));
  if (missing.length || target.PROD_V2_MIGRATIONS_READY !== 'true' ||
      target.YOUTUBE_SYNC_ENABLED !== 'false' || target.UPSTASH_VIDEO_VECTOR_READ_ONLY !== 'true' ||
      target.AUTH_JWT_KEYS === source.AUTH_JWT_KEYS) throw new Error('Production configuration requires review');
  const backend = path.resolve(__dirname, '../apps/backend');
  function migrate(apply) {
    const result = spawnSync(process.execPath, ['scripts/migrate-prod-v1-to-v2.cjs'], {
      cwd: backend, stdio: 'inherit', env: { ...process.env, SOURCE_DATABASE_URL: source.DATABASE_URL,
        DATABASE_URL: target.DATABASE_URL, PROD_V2_MIGRATION_HOST: host,
        PROD_V2_MIGRATION_SCOPE: 'all', PROD_V2_MIGRATION_APPLY: String(apply) },
    });
    if (result.status !== 0) throw new Error('Migration ' + (apply ? 'apply' : 'dry run') + ' failed');
  }
  migrate(false);
  if (operation === 'apply') {
    await require('./prod-v2-backup.cjs').createBackup(host);
    for (const k of copy) {
      await api('services/' + targetId + '/env-vars/' + k, 'PUT', { key: k, value: source[k] });
      console.log('Configured shared integration: ' + k);
    }
    migrate(true);
  }
}
main().catch(e => { console.error(e.message?.startsWith('Render API returned') ||
  /^(Distinct Render|Invalid operation|Unexpected|Production configuration|Migration |Neon |Created Neon )/.test(e.message)
    ? e.message : 'Production operation failed; inspect configuration without exposing secrets'); process.exitCode = 1; });

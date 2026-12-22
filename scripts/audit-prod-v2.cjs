// Inspect V2 configuration without reading legacy services or printing secret values.
function audit(env) {
  const issues = [];
  const expected = {
    PRODUCTION_GENERATION: 'v2',
    PROD_V2_MIGRATIONS_READY: 'true',
    API_BASE_URL: 'https://christianapp-prod-v2.onrender.com',
    CACHE_PREFIX: 'ct:christian_tube_prod_v2',
    YOUTUBE_SYNC_ENABLED: 'true',
    SYNC_ON_BOOT: 'false',
    CLONE_DB_ON_DEPLOY: 'false',
    UPSTASH_VIDEO_VECTOR_NAMESPACE: 'christian_tube_prod_v2_videos',
    UPSTASH_VIDEO_VECTOR_READ_ONLY: 'false',
    UPSTASH_RAG_NAMESPACE: 'christian_tube_prod_v2',
    SERMON_UPSTASH_VECTOR_NAMESPACE: 'christian_tube_prod_v2',
    LEGACY_USER_LOGIN_REFRESH_ENABLED: 'true',
  };
  for (const [key, value] of Object.entries(expected)) if (env[key] !== value) issues.push(key);
  try {
    require('../deployment/prod-v2/validate-migration-url.cjs')
      .validateMigrationUrls(env.DATABASE_URL, env.DIRECT_URL, env.PROD_V2_DATABASE_USER);
    const host = new URL(env.DIRECT_URL).hostname;
    if (host !== 'db.prisma.io' && !/^ep-misty-queen-boz3phuo\./.test(host)) issues.push('DIRECT_URL');
  } catch { issues.push('DATABASE_URL', 'DIRECT_URL'); }
  for (const key of ['AUTH_JWT_KEYS', 'INTERNAL_JOB_SECRET', 'LEGACY_USER_READ_DATABASE_URL', 'WEB_SUB_V2_SECRET',
    'YOUTUBE_API_KEY', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN', 'UPSTASH_VECTOR_REST_URL', 'UPSTASH_VECTOR_REST_TOKEN',
    'SERMON_UPSTASH_VECTOR_REST_URL', 'SERMON_UPSTASH_VECTOR_REST_TOKEN']) {
    if (!env[key]) issues.push(key);
  }
  if (env.PROD_V2_MIRROR_NOTICES_ENABLED === 'true') issues.push('PROD_V2_MIRROR_NOTICES_ENABLED');
  return [...new Set(issues)];
}
module.exports = { audit };
if (require.main === module) {
  (async () => {
    const { RENDER_API_KEY: token, RENDER_PROD_V2_SERVICE_ID: id } = process.env;
    if (!token || !id) throw new Error('Render credentials required');
    async function get(path) {
      const res = await fetch('https://api.render.com/v1/' + path, { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) throw new Error('Render API returned HTTP ' + res.status);
      return res.json();
    }
    const service = await get('services/' + id);
    if (service.name !== 'christianapp-prod-v2') throw new Error('Unexpected service');
    const env = {};
    let cursor;
    do {
      const page = await get('services/' + id + '/env-vars?limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      for (const row of page) env[row.envVar.key] = row.envVar.value;
      cursor = page.length === 100 ? page.at(-1).cursor : null;
    } while (cursor);
    const issues = audit(env);
    console.log(issues.length ? 'Review V2 settings: ' + issues.join(', ') : 'V2 configuration verified');
    if (issues.length) process.exitCode = 1;
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}

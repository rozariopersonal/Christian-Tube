const sourceId = process.env.RENDER_PROD_SERVICE_ID;
const targetId = process.env.RENDER_PROD_V2_SERVICE_ID;
const key = process.env.RENDER_API_KEY;
async function api(endpoint, method = 'GET', body) {
  const response = await fetch('https://api.render.com/v1/' + endpoint, {
    method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error('Render HTTP ' + response.status);
  return response.json();
}
async function vars(id) {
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
function effective(v) {
  return {
    url: v.SERMON_UPSTASH_VECTOR_REST_URL || v.UPSTASH_RAG_VECTOR_REST_URL || v.UPSTASH_VECTOR_REST_URL,
    token: v.SERMON_UPSTASH_VECTOR_REST_TOKEN || v.UPSTASH_RAG_VECTOR_REST_TOKEN || v.UPSTASH_VECTOR_REST_TOKEN,
    read: v.SERMON_UPSTASH_VECTOR_READ_ONLY_TOKEN || v.UPSTASH_RAG_VECTOR_READ_ONLY_TOKEN,
    namespace: v.SERMON_UPSTASH_VECTOR_NAMESPACE || v.UPSTASH_RAG_NAMESPACE || 'video-chunks',
  };
}
async function main() {
  if (!key || !sourceId || !targetId || sourceId === targetId) throw new Error('Invalid service IDs');
  const [s, t] = await Promise.all([api('services/' + sourceId), api('services/' + targetId)]);
  if (s.name !== 'ChristianApp' || t.name !== 'christianapp-prod-v2') throw new Error('Unexpected services');
  const [source, target] = await Promise.all([vars(sourceId), vars(targetId)]);
  if (process.env.CONFIGURE_PROXY === 'true') {
    if (!target.SERMON_UPSTASH_VECTOR_REST_TOKEN || !target.AUTH_JWT_KEYS) throw new Error('Configuration verification failed');
    await api('services/' + targetId + '/env-vars/SERMON_PROXY_PUBLIC_URL', 'PUT',
      { key: 'SERMON_PROXY_PUBLIC_URL', value: 'https://christianapp-prod-v2.onrender.com' });
    console.log('Configured V2 Moment compatibility proxy origin');
    return;
  }
  const a = effective(source), b = effective(target);
  console.log('Legacy Moment settings present: URL=' + !!a.url + ', read-only token=' + !!a.read + ', namespace=' + !!a.namespace);
  console.log('V2 matches legacy: URL=' + (a.url === b.url) + ', read-only token=' + (a.read === b.read) + ', namespace=' + (a.namespace === b.namespace));
  console.log('Legacy vector variable names: ' + Object.keys(source).filter(k => /VECTOR|SERMON_UPSTASH|UPSTASH_RAG/.test(k)).sort().join(', '));
  console.log('Namespaces: legacy=' + a.namespace + ', V2=' + b.namespace);
  const videoNamespace = v => v.UPSTASH_VIDEO_VECTOR_NAMESPACE ||
    (v.INSTANCE_ID && v.INSTANCE_ID !== 'christian_tube' ? 'videos_' + v.INSTANCE_ID : 'videos');
  console.log('Video search namespaces: legacy=' + videoNamespace(source) + ', V2=' + videoNamespace(target));
  const token = source.SERMON_UPSTASH_VECTOR_REST_TOKEN || source.UPSTASH_RAG_VECTOR_REST_TOKEN || source.UPSTASH_VECTOR_REST_TOKEN;
  if (a.url && token) {
    const response = await fetch(a.url.replace(/\/+$/, '') + '/query-data/' + encodeURIComponent(a.namespace), {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'faith', topK: 1, includeMetadata: true, includeData: true, queryMode: 'HYBRID' }),
    });
    const payload = response.ok ? await response.json() : {};
    console.log('Legacy index query HTTP=' + response.status + ', hits=' + (Array.isArray(payload.result) ? payload.result.length : 0));
  } else console.log('Legacy server query credentials absent');
  if (process.env.APPLY !== 'true') return;
  if (!a.url || !a.token || !new URL(a.url).hostname.endsWith('.upstash.io')) throw new Error('Legacy server credentials unavailable or invalid');
  const settings = {
    SERMON_UPSTASH_VECTOR_REST_URL: a.url,
    SERMON_UPSTASH_VECTOR_REST_TOKEN: a.token,
    SERMON_UPSTASH_VECTOR_NAMESPACE: a.namespace,
  };
  for (const [name, value] of Object.entries(settings)) {
    await api('services/' + targetId + '/env-vars/' + name, 'PUT', { key: name, value });
    console.log('Configured ' + name);
  }
  const updated = effective(await vars(targetId));
  if (updated.url !== a.url || updated.token !== a.token || updated.namespace !== a.namespace) throw new Error('Configuration verification failed');
  console.log('Verified V2 Moment settings match legacy');
}
main().catch(e => { console.error(/^Render HTTP [0-9]+$|^Invalid service IDs$|^Unexpected services$|^Legacy server credentials unavailable or invalid$|^Configuration verification failed$/.test(e.message) ? e.message : 'Operation failed'); process.exitCode = 1; });



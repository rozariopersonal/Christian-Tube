// Copy the public sermon index without recomputing embeddings.
// Credentials and explicit approval are supplied through the environment.
const SOURCE = 'video-chunks';
const TARGET = 'christian_tube_prod_v2';

function validateVector(record) {
  if (!record || typeof record.id !== 'string' || !record.id ||
      !Array.isArray(record.vector) || record.vector.length !== 1024 ||
      !record.sparseVector || !Array.isArray(record.sparseVector.indices) ||
      !Array.isArray(record.sparseVector.values)) {
    throw new Error('Unexpected source vector shape');
  }
  const { id, vector, sparseVector, metadata, data } = record;
  return { id, vector, sparseVector, metadata, data };
}

async function migrate(env) {
  const url = (env.UPSTASH_VECTOR_REST_URL || '').replace(/\/+$/, '');
  const token = env.UPSTASH_VECTOR_REST_TOKEN;
  if (!url || !token || new URL(url).protocol !== 'https:') {
    throw new Error('HTTPS vector endpoint and token are required');
  }
  const apply = env.PROD_V2_VECTOR_MIGRATION_APPLY === 'true';
  if (apply && env.PROD_V2_VECTOR_MIGRATION_TARGET !== TARGET) {
    throw new Error('Explicit target namespace approval is required');
  }
  async function request(path, body) {
    for (let attempt = 0; attempt < 6; attempt++) {
      let response;
      try {
        response = await fetch(url + path, {
          method: body ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(60000),
        });
      } catch {
        if (attempt === 5) throw new Error('Vector request failed');
      }
      if (response?.ok) {
        const result = await response.json();
        if (result.error || result.result === undefined) throw new Error('Invalid vector response');
        return result.result;
      }
      if (response && response.status !== 429 && response.status < 500) {
        throw new Error('Vector request failed (HTTP ' + response.status + ')');
      }
      if (attempt === 5) throw new Error('Vector request retries exhausted');
      await new Promise(resolve => setTimeout(resolve, Math.min(16000, 500 * 2 ** attempt)));
    }
  }
  const info = await request('/info');
  if (info.dimension !== 1024 || info.indexType !== 'HYBRID' || !info.namespaces[SOURCE]) {
    throw new Error('Expected the existing 1024-dimensional hybrid source index');
  }
  console.log('Source vectors: ' + info.namespaces[SOURCE].vectorCount +
    '; target vectors: ' + (info.namespaces[TARGET]?.vectorCount || 0));
  if (!apply) return;
  let cursor = '0', count = 0;
  do {
    const page = await request('/range/' + SOURCE, {
      cursor, limit: 50, includeVectors: true, includeMetadata: true, includeData: true,
    });
    if (!Array.isArray(page.vectors) || typeof page.nextCursor !== 'string' ||
        (page.nextCursor && page.nextCursor === cursor)) {
      throw new Error('Invalid vector pagination');
    }
    const vectors = page.vectors.map(validateVector);
    if (vectors.length) {
      const result = await request('/upsert/' + TARGET, vectors);
      if (result !== 'Success') throw new Error('Vector upsert failed');
      const found = await request('/fetch/' + TARGET, {
        ids: vectors.map(v => v.id), includeMetadata: false, includeVectors: false,
      });
      if (!Array.isArray(found) || found.length !== vectors.length ||
          found.some((v, i) => v?.id !== vectors[i].id)) {
        throw new Error('Vector verification failed');
      }
      count += vectors.length;
    }
    cursor = page.nextCursor;
    if (count && count % 1000 === 0) console.log('Verified vectors: ' + count);
  } while (cursor);
  console.log('Verified vectors: ' + count);
}

module.exports = { validateVector, migrate };
if (require.main === module) {
  migrate(process.env).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

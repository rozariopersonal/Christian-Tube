const test = require('node:test');
const assert = require('node:assert/strict');
const { validateVector, migrate } = require('./migrate-prod-v2-vectors.cjs');

const vector = id => ({
  id, vector: Array(1024).fill(0.1), sparseVector: { indices: [1], values: [0.5] },
  metadata: { videoId: 'public-video' }, data: 'sample',
});
const env = { UPSTASH_VECTOR_REST_URL: 'https://example.test', UPSTASH_VECTOR_REST_TOKEN: 'test' };

test('requires complete hybrid vectors', () => {
  assert.deepEqual(validateVector(vector('a')), vector('a'));
  assert.throws(() => validateVector({ id: 'a', vector: [1] }));
  assert.throws(() => validateVector(null));
});

test('requires explicit target approval before applying', async () => {
  await assert.rejects(migrate({ ...env, PROD_V2_VECTOR_MIGRATION_APPLY: 'true' }), /approval/);
  await assert.rejects(migrate({ ...env, UPSTASH_VECTOR_REST_URL: 'http://example.test' }), /HTTPS/);
});

test('copies and verifies paginated vectors into the approved namespace', async () => {
  const originalFetch = global.fetch;
  const written = [];
  global.fetch = async (url, options) => {
    const body = options.body && JSON.parse(options.body);
    let result;
    if (url.endsWith('/info')) {
      result = { dimension: 1024, indexType: 'HYBRID', namespaces: { 'video-chunks': { vectorCount: 2 } } };
    } else if (url.endsWith('/range/video-chunks')) {
      result = body.cursor === '0' ? { vectors: [vector('a')], nextCursor: '1' }
        : { vectors: [vector('b')], nextCursor: '' };
    } else if (url.endsWith('/upsert/christian_tube_prod_v2')) {
      written.push(...body);
      result = 'Success';
    } else if (url.endsWith('/fetch/christian_tube_prod_v2')) {
      result = body.ids.map(id => ({ id }));
    } else {
      throw new Error('Unexpected endpoint');
    }
    return { ok: true, json: async () => ({ result }) };
  };
  try {
    await migrate({ ...env, PROD_V2_VECTOR_MIGRATION_APPLY: 'true',
      PROD_V2_VECTOR_MIGRATION_TARGET: 'christian_tube_prod_v2' });
    assert.deepEqual(written.map(v => v.id), ['a', 'b']);
  } finally {
    global.fetch = originalFetch;
  }
});

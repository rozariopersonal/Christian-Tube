const test = require('node:test');
const assert = require('node:assert/strict');
const { reusableVector, run } = require('./cutover-prod-v2-video-vectors.cjs');

test('only reuses complete vectors for identical document text', () => {
  const document = { id: 'v', data: 'new', metadata: { type: 'VIDEO' } };
  const vector = { id: 'v', data: 'new', vector: Array(1024).fill(0),
    sparseVector: { indices: [1], values: [1] }, metadata: { old: true } };
  assert.deepEqual(reusableVector(vector, document), { ...vector, metadata: document.metadata });
  assert.equal(reusableVector({ ...vector, data: 'old' }, document), null);
  assert.equal(reusableVector({ ...vector, vector: [] }, document), null);
  assert.equal(reusableVector(null, document), null);
});

test('refuses other databases and unapproved writes', async () => {
  await assert.rejects(run({ DATABASE_URL: 'postgresql://user@other/db',
    UPSTASH_VECTOR_REST_URL: 'https://example.test', UPSTASH_VECTOR_REST_TOKEN: 'test' }), /Approved/);
  await assert.rejects(run({ DATABASE_URL: 'postgresql://user@ep-misty-queen-boz3phuo-pooler.example/db',
    UPSTASH_VECTOR_REST_URL: 'https://example.test', UPSTASH_VECTOR_REST_TOKEN: 'test',
    PROD_V2_VIDEO_VECTOR_APPLY: 'true' }), /approval/);
});

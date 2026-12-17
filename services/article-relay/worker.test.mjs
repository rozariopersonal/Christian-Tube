import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { consume, ingress } from './worker.mjs';

const now = 1_780_000_000_000;
const revision = 'a'.repeat(40);
const key = 'publisher-fixture';
const message = (timestamp, signedRevision, actualRevision = signedRevision) => new Request('https://test.local/articles/publish', {
  method: 'POST',
  headers: {
    'x-article-timestamp': String(timestamp),
    'x-article-revision': actualRevision,
    'x-article-signature': createHmac('sha256', key).update(`article-release-v1\n${timestamp}\n${signedRevision}`).digest('hex'),
  },
});

test('accepts only a current valid revision signature and waits for enqueue', async () => {
  const queued = [];
  const env = { ARTICLE_PUBLISH_SECRET: key, ARTICLE_QUEUE: { send: async (x) => queued.push(x) } };
  const current = now / 1000;
  assert.equal((await ingress(message(current - 301, revision), env, now)).status, 401);
  assert.equal((await ingress(message(current + 301, revision), env, now)).status, 401);
  assert.equal((await ingress(message(current, revision, 'b'.repeat(40)), env, now)).status, 401);
  assert.equal((await ingress(message(current, 'unstable'), env, now)).status, 401);
  assert.equal((await ingress(new Request('https://test.local/nope'), env, now)).status, 404);
  assert.deepEqual(queued, []);
  const accepted = await ingress(message(current, revision), env, now);
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { accepted: true });
  assert.deepEqual(queued, [{ revision }]);
  env.ARTICLE_QUEUE.send = async () => { throw Error('queue unavailable'); };
  assert.equal((await ingress(message(current, revision), env, now)).status, 503);
});

test('cold or malformed backend responses retry; only precise acceptance acknowledges', async () => {
  const env = { CONTENT_RELAY_SECRET: 'relay-fixture', RENDER_ARTICLE_ORIGIN: 'https://alpha.onrender.com' };
  const outcomes = [];
  const msgs = (count) => [{ body: { revision }, attempts: count, ack: () => outcomes.push('ack'),
    retry: ({ delaySeconds }) => outcomes.push(delaySeconds) }];
  for (const body of ['<html>cold</html>', '{"accepted":"true"}', '{"ok":true}']) {
    await consume({ messages: msgs(10) }, env, async () => new Response(body));
  }
  await consume({ messages: msgs(1) }, env, async () => Response.json({ accepted: true }, { status: 503 }));
  await consume({ messages: msgs(1) }, env, async (url, options) => {
    assert.equal(url, 'https://alpha.onrender.com/notifications/ingest/articles');
    assert.equal(options.headers['x-content-relay-secret'], 'relay-fixture');
    assert.deepEqual(JSON.parse(options.body), { revision });
    return Response.json({ accepted: true });
  });
  assert.deepEqual(outcomes, [300, 300, 300, 30, 'ack']);
});

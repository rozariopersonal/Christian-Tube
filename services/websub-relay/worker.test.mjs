import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { receive, consume, renew, retryDelay } from './worker.mjs';

const alpha = 'UC' + 'A'.repeat(22);
const other = 'UC' + 'B'.repeat(22);
const origin = 'https://relay.example.test';
const endpoint = 'https://alpha.example.test/sync/webhook/relay';
const callbackSecret = 'a'.repeat(32);
const forwardSecret = 'b'.repeat(32);
const callback = origin + '/youtube/websub/' + callbackSecret;
const topic = (id) => 'https://www.youtube.com/xml/feeds/videos.xml?channel_id=' + id;
const xml = (id = alpha) => '<feed><entry><yt:channelId>' + id + '</yt:channelId><title>தமிழ்</title></entry></feed>';
const headers = { 'content-type': 'application/atom+xml; charset=utf-8' };
const post = (content = xml(), url = callback, h = headers) => new Request(url, { method: 'POST', headers: h, body: content });
const challenge = (id, value = ' a&b=+ ') => new Request(callback + '?' + new URLSearchParams({
  'hub.mode': 'subscribe',
  'hub.topic': topic(id),
  'hub.challenge': value,
}));

function fixture(send = async () => {}) {
  return {
    WEB_SUB_CALLBACK_SECRET: callbackSecret,
    WEB_SUB_RELAY_SECRET: forwardSecret,
    WEB_SUB_CALLBACK_ORIGIN: origin,
    RENDER_RELAY_URL: endpoint,
    YOUTUBE_CHANNEL_IDS: alpha,
    WEB_SUB_QUEUE: { send },
  };
}

function entry(body, attempts = 1) {
  const actions = [];
  return [{ body, attempts, ack: () => actions.push('ack'), retry: ({ delaySeconds }) => actions.push(delaySeconds) }, actions];
}

const encoded = (source) => ({ version: 1, atom: Buffer.from(source).toString('base64') });

test('readiness is safe to expose and rejects missing setup', async () => {
  const result = await receive(new Request(origin + '/healthz'), fixture());
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal((await receive(new Request(origin + '/healthz'), fixture())).headers.get('cache-control'), 'no-store');
  assert.equal((await receive(new Request(origin + '/healthz'), { ...fixture(), WEB_SUB_RELAY_SECRET: '' })).status, 503);
});
test('challenge matches the exact topic and body, with no Render call', async () => {
  const response = await receive(challenge(alpha), fixture(() => assert.fail('should not enqueue')));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), ' a&b=+ ');
  assert.equal((await receive(challenge(other), fixture())).status, 404);
  assert.equal((await receive(new Request(challenge(alpha).url + '&hub.topic=' + encodeURIComponent(topic(other))), fixture())).status, 404);
});
test('rejects wrong callback, unapproved/mixed channel payloads and DTD', async () => {
  const env = fixture(() => assert.fail('should not enqueue'));
  assert.equal((await receive(post(xml(), origin + '/youtube/websub/incorrect-secret'), env)).status, 404);
  assert.equal((await receive(post(xml(other)), env)).status, 400);
  assert.equal((await receive(post(xml() + xml(other)), env)).status, 400);
  assert.equal((await receive(post('<!DOCTYPE feed>' + xml()), env)).status, 400);
  assert.equal((await receive(post(xml(), callback, { 'content-type': 'text/plain' }), env)).status, 415);
});
test('rejects claimed or actual oversized request bodies', async () => {
  const env = fixture(() => assert.fail('should not enqueue'));
  assert.equal((await receive(post(xml(), callback, { ...headers, 'content-length': '65537' }), env)).status, 413);
  assert.equal((await receive(post(xml() + 'x'.repeat(65537)), env)).status, 413);
});
test('awaits durable enqueue before acknowledging, and preserves original bytes', async () => {
  let complete, sendStarted;
  const unblocked = new Promise((resolve) => { complete = resolve; });
  const started = new Promise((resolve) => { sendStarted = resolve; });
  let acknowledged = false;
  const pending = receive(post(), fixture(async (message) => {
    assert.deepEqual(message, encoded(xml()));
    sendStarted();
    await unblocked;
  })).then((result) => { acknowledged = true; return result; });
  await started;
  assert.equal(acknowledged, false);
  complete();
  assert.equal((await pending).status, 204);
  assert.equal((await receive(post(), fixture(async () => { throw Error('mock'); }))).status, 503);
});
test('Render must return the explicit JSON acknowledgment before ack', async () => {
  const env = fixture();
  const [message, a] = entry(encoded(xml()));
  await consume({ messages: [message] }, env, async (url, init) => {
    assert.equal(url.toString(), endpoint);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal);
    assert.equal(init.headers['x-websub-relay-secret'], forwardSecret);
    assert.equal(Buffer.from(init.body).toString(), xml());
    return Response.json({ accepted: true });
  });
  assert.deepEqual(a, ['ack']);
});
test('retries HTML startup pages, unconfirmed JSON, network timeouts and non-2xx', async () => {
  const attempts = [
    () => new Response('<html>Waiting for Render</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    () => Response.json({ accepted: false }),
    () => Response.json({ accepted: true }, { status: 503 }),
    () => new Response(null, { status: 204 }),
    () => new Response('invalid-json', { headers: { 'content-type': 'application/json' } }),
    () => { throw new DOMException('mock timeout', 'TimeoutError'); },
  ];
  for (const fetcher of attempts) {
    const [message, actions] = entry(encoded(xml()), 2);
    await consume({ messages: [message] }, fixture(), fetcher);
    assert.deepEqual(actions, [40]);
  }
  assert.equal(retryDelay(99), 3600);
});
test('each batch item is acknowledged independently and redelivery preserves bytes', async () => {
  const envelope = encoded(xml());
  const [first, a] = entry(envelope);
  const [second, b] = entry(envelope, 2);
  const bodies = [];
  await consume({ messages: [first, second] }, fixture(), (_url, init) => {
    bodies.push(Buffer.from(init.body).toString());
    return bodies.length === 1 ? new Response('', { status: 502 }) : Response.json({ accepted: true });
  });
  assert.deepEqual(bodies, [xml(), xml()]);
  assert.deepEqual(a, [20]);
  assert.deepEqual(b, ['ack']);
});
test('renews only configured channels via hub, with no Render calls', async () => {
  const calls = [];
  await renew({ ...fixture(), YOUTUBE_CHANNEL_IDS: alpha + ',' + alpha + ',' + other }, async (url, init) => {
    assert.equal(url, 'https://pubsubhubbub.appspot.com/subscribe');
    assert.equal(init.body.get('hub.callback'), callback);
    assert.equal(init.body.get('hub.mode'), 'subscribe');
    assert.equal(init.body.get('hub.lease_seconds'), '864000');
    calls.push(init.body.get('hub.topic'));
    return new Response(null, { status: 202 });
  });
  assert.deepEqual(calls, [topic(alpha), topic(other)]);
  await assert.rejects(renew(fixture(), () => new Response('ignored', { status: 503 })), /failed: 1/);
});

test('deployed handler accepts Cloudflare execution context as argument three', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ accepted: true }));
  const [message, actions] = entry(encoded(xml()));
  await worker.queue({ messages: [message] }, fixture(), { waitUntil: () => {} });
  assert.deepEqual(actions, ['ack']);
});

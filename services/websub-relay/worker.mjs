const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const SECRET_PATH = /^[A-Za-z0-9_-]{32,128}$/;
const HUB_URL = 'https://pubsubhubbub.appspot.com/subscribe';
const TOPIC_PREFIX = 'https://www.youtube.com/xml/feeds/videos.xml?channel_id=';
const MAX_XML_BYTES = 64 * 1024;
const MAX_ACK_BYTES = 4 * 1024;
const RENDER_TIMEOUT_MS = 20_000;

const callbackPath = (secret) => '/youtube/websub/' + secret;

function config(env) {
  const channels = new Set(String(env.YOUTUBE_CHANNEL_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean));
  if (!channels.size || channels.size > 20 || [...channels].some((id) => !CHANNEL_ID.test(id))) {
    throw new Error('Invalid test channel configuration');
  }
  if (!SECRET_PATH.test(env.WEB_SUB_CALLBACK_SECRET ?? '') ||
      typeof env.WEB_SUB_RELAY_SECRET !== 'string' || env.WEB_SUB_RELAY_SECRET.length < 32 ||
      env.WEB_SUB_CALLBACK_SECRET === env.WEB_SUB_RELAY_SECRET ||
      !env.WEB_SUB_QUEUE || typeof env.WEB_SUB_QUEUE.send !== 'function') {
    throw new Error('Missing webhook bindings');
  }
  const origin = new URL(env.WEB_SUB_CALLBACK_ORIGIN);
  const endpoint = new URL(env.RENDER_RELAY_URL);
  if (origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash ||
      endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
      endpoint.pathname !== '/sync/webhook/relay' || endpoint.search || endpoint.hash) {
    throw new Error('Invalid webhook URLs');
  }
  return { channels, callback: origin.origin + callbackPath(env.WEB_SUB_CALLBACK_SECRET), endpoint };
}

function response(status, body = null) {
  return new Response(body, { status, headers: { 'cache-control': 'no-store' } });
}

async function boundedBytes(message, limit) {
  const length = message.headers.get('content-length');
  if (length && Number(length) > limit) return null;
  if (!message.body) return new Uint8Array(0);
  const reader = message.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      // Cancel without waiting for the peer to finish streaming.
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== 'string' || !value || value.length > Math.ceil(MAX_XML_BYTES / 3) * 4) {
    throw new Error('Invalid queued webhook');
  }
  const bytes = Uint8Array.from(atob(value), (byte) => byte.charCodeAt(0));
  if (bytes.length > MAX_XML_BYTES) throw new Error('Oversized queued webhook');
  return bytes;
}

function approvedFeed(xml, channels) {
  // This is an input filter, not the authoritative parser. Render still verifies
  // each video against YouTube and processes the original, unmodified Atom feed.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return false;
  const ids = [...xml.matchAll(/<yt:channelId>([^<]+)<\/yt:channelId\s*>/g)].map((m) => m[1].trim());
  return ids.length > 0 && ids.every((id) => channels.has(id));
}

export async function receive(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/healthz' && request.method === 'GET') {
    try {
      config(env);
      return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
    } catch {
      return response(503);
    }
  }
  if (!SECRET_PATH.test(env.WEB_SUB_CALLBACK_SECRET ?? '') ||
      url.pathname !== callbackPath(env.WEB_SUB_CALLBACK_SECRET)) return response(404);

  let settings;
  try {
    settings = config(env);
  } catch {
    return response(503);
  }

  if (request.method === 'GET') {
    const mode = url.searchParams.get('hub.mode');
    const topic = url.searchParams.get('hub.topic');
    const challenge = url.searchParams.get('hub.challenge');
    if (!['subscribe', 'unsubscribe'].includes(mode) || !topic || !challenge || challenge.length > 4096 ||
        ![...settings.channels].some((id) => topic === TOPIC_PREFIX + id) ||
        ['hub.mode', 'hub.topic', 'hub.challenge'].some((key) => url.searchParams.getAll(key).length !== 1)) {
      return response(404);
    }
    return response(200, challenge);
  }
  if (request.method !== 'POST') return response(405);
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (!['application/atom+xml', 'application/xml', 'text/xml'].includes(type)) return response(415);

  let bytes, xml;
  try {
    bytes = await boundedBytes(request, MAX_XML_BYTES);
    if (!bytes) return response(413);
    xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return response(400);
  }
  if (!approvedFeed(xml, settings.channels)) return response(400);

  try {
    await env.WEB_SUB_QUEUE.send({ version: 1, atom: toBase64(bytes) });
  } catch {
    console.warn('WebSub event was not saved to the queue');
    // Do not acknowledge the hub if the queue rejected the write.
    return response(503);
  }
  return response(204);
}

export function retryDelay(attempts) {
  return Math.min(3600, 20 * (2 ** Math.min(8, Math.max(0, (attempts || 1) - 1))));
}

export async function consume(batch, env, fetcher = fetch) {
  for (const message of batch.messages) {
    try {
      const { endpoint, channels } = config(env);
      if (message.body?.version !== 1) throw new Error('Unsupported webhook envelope');
      const bytes = fromBase64(message.body.atom);
      if (!approvedFeed(new TextDecoder('utf-8', { fatal: true }).decode(bytes), channels)) {
        throw new Error('Queued channel is not enabled');
      }

      const result = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/atom+xml; charset=utf-8',
          'x-websub-relay-secret': env.WEB_SUB_RELAY_SECRET,
        },
        body: bytes,
        redirect: 'error',
        signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
      });
      const type = result.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (!result.ok || type !== 'application/json') {
        void result.body?.cancel().catch(() => {});
        throw new Error('Render did not confirm processing');
      }
      const acknowledgment = await boundedBytes(result, MAX_ACK_BYTES);
      if (!acknowledgment || JSON.parse(new TextDecoder().decode(acknowledgment))?.accepted !== true) {
        throw new Error('Render did not confirm processing');
      }
      message.ack();
    } catch {
      // Cloudflare delivers at least once. Render's authenticated handler owns
      // idempotency; keeping the original event permits replay after any failure.
      console.warn('WebSub relay retry', { attempt: message.attempts });
      message.retry({ delaySeconds: retryDelay(message.attempts) });
    }
  }
}

export async function renew(env, fetcher = fetch) {
  const { callback, channels } = config(env);
  let failed = 0;
  for (const id of channels) {
    try {
      const result = await fetcher(HUB_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          'hub.callback': callback,
          'hub.mode': 'subscribe',
          'hub.topic': TOPIC_PREFIX + id,
          'hub.lease_seconds': '864000',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      void result.body?.cancel().catch(() => {});
      if (!result.ok) failed += 1;
    } catch {
      failed += 1;
    }
  }
  if (failed) throw new Error('WebSub renewal requests failed: ' + failed);
}

export default {
  fetch: receive,
  queue: (batch, env) => consume(batch, env),
  scheduled: (_controller, env, ctx) => ctx.waitUntil(renew(env)),
};

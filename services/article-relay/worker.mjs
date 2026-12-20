const PATH = '/articles/publish';
const AUDIO_PATH = '/audio/publish';
const FRESH_SECONDS = 300;
const REVISION = /^[0-9a-f]{40}$/;
const SIGNATURE = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();
const response = (status, accepted = false) => Response.json({ accepted }, { status });
const validRevision = (value) => typeof value === 'string' && REVISION.test(value);

export async function ingress(request, env, now = Date.now()) {
  const url = new URL(request.url);
  const audio = url.pathname === AUDIO_PATH;
  if ((!audio && url.pathname !== PATH) || url.search) return response(404);
  if (request.method !== 'POST') return response(405);
  if (audio && env.AUDIO_PUBLISH_ENABLED !== 'true') return response(404);
  const secret = audio ? env.AUDIO_PUBLISH_SECRET : env.ARTICLE_PUBLISH_SECRET;
  if (!secret) return response(503);
  const timestamp = request.headers.get('x-article-timestamp') || '';
  const signature = request.headers.get('x-article-signature') || '';
  const revision = request.headers.get('x-article-revision') || '';
  if (!validRevision(revision) || !/^\d{10}$/.test(timestamp) || !SIGNATURE.test(signature) ||
      Math.abs(Math.floor(now / 1000) - Number(timestamp)) > FRESH_SECONDS || request.body) {
    return response(401);
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g), (hex) => parseInt(hex, 16));
  const valid = await crypto.subtle.verify('HMAC', key, bytes,
    encoder.encode(`${audio ? 'audio' : 'article'}-release-v1\n${timestamp}\n${revision}`));
  if (!valid) return response(401);
  try {
    await env.ARTICLE_QUEUE.send(audio ? { revision, kind: 'audio' } : { revision });
    return response(202, true);
  } catch {
    return response(503);
  }
}

export async function consume(batch, env, fetchBackend = fetch) {
  for (const msg of batch.messages) {
    const revision = msg.body?.revision;
    const kind = msg.body?.kind;
    if (!validRevision(revision) || (kind !== undefined && kind !== 'audio')) {
      msg.ack();
      continue;
    }
    try {
      const relaySecret = kind === 'audio' ? env.AUDIO_RELAY_SECRET : env.CONTENT_RELAY_SECRET;
      if (!relaySecret || !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(env.RENDER_ARTICLE_ORIGIN)) {
        throw new Error('Relay not configured');
      }
      const result = await fetchBackend(env.RENDER_ARTICLE_ORIGIN + '/notifications/ingest/' + (kind === 'audio' ? 'audio' : 'articles'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-content-relay-secret': relaySecret },
        body: JSON.stringify({ revision }),
        redirect: 'error',
        signal: AbortSignal.timeout(80_000),
      });
      if (result.ok && (await result.json())?.accepted === true) {
        msg.ack();
        continue;
      }
    } catch {
      // Keep the revision queued on network failure, startup HTML or invalid acknowledgments.
    }
    msg.retry({ delaySeconds: Math.min(300, 15 * 2 ** Math.min(msg.attempts, 5)) });
  }
}

export default { fetch: (request, env) => ingress(request, env), queue: (batch, env) => consume(batch, env) };

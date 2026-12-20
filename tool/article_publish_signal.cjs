const { createHmac } = require('node:crypto');
(async () => {
  const revision = process.env.ARTICLE_REVISION;
  const origin = process.env.ARTICLE_PUBLISH_ORIGIN;
  const secret = process.env.ARTICLE_PUBLISH_SECRET;
  if (!/^[0-9a-f]{40}$/.test(revision) || !/^https:\/\/christianapp-alpha-article-relay\.[a-z0-9-]+\.workers\.dev$/.test(origin) || !secret) {
    throw new Error('Invalid Alpha article publisher configuration');
  }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`article-release-v1\n${timestamp}\n${revision}`).digest('hex');
  const res = await fetch(origin + '/articles/publish', {
    method: 'POST',
    headers: { 'x-article-timestamp': timestamp, 'x-article-revision': revision, 'x-article-signature': signature },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status !== 202 || (await res.json())?.accepted !== true) throw new Error('Relay did not accept the revision');
  console.log('Alpha article revision queued.');
})().catch(() => {
  console.error('Alpha article revision could not be queued.');
  process.exitCode = 1;
});

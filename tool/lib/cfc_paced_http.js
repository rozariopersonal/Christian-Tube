const { getBytes } = require('./http_bytes');
const { decodeUtf8 } = require('./utf8_stream');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function retryAfterMs(value, now = Date.now()) {
  if (!value) return null;
  if (/^[0-9]+$/.test(value.trim())) return Number(value.trim()) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

/** Pace the rebuild and stop on persistent rate limiting so it can be resumed. */
function createPacedFetcher({ request = getBytes, wait = sleep, now = Date.now, interval = 1000 } = {}) {
  let last = null;
  return async function fetchText(url) {
    for (let attempt = 0; ; attempt++) {
      if (last !== null) await wait(Math.max(0, interval - (now() - last)));
      last = now();
      try {
        const bytes = await request(url, { headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChristianAppBookPipeline/1.0',
        } });
        return decodeUtf8(bytes, { allowReplacement: true });
      } catch (error) {
        if (error.status !== 429) throw error;
        const delay = retryAfterMs(error.retryAfter, now()) ?? 60000 * 2 ** attempt;
        if (attempt >= 2 || delay > 300000) {
          const limited = new Error(`Rate limited at ${url}; retry after at least ${Math.ceil(delay / 1000)}s`);
          limited.code = 'CFC_RATE_LIMIT';
          throw limited;
        }
        console.warn(`Rate limited at ${url}; waiting ${Math.ceil(delay / 1000)}s`);
        await wait(delay);
      }
    }
  };
}

module.exports = { retryAfterMs, createPacedFetcher };

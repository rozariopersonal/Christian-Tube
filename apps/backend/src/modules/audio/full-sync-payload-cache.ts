import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';

const compress = promisify(gzip);
const decompress = promisify(gunzip);
const TTL_MS = 60 * 60 * 1000;

/** Keeps the legacy full-sync response off Redis while sharing concurrent loads. */
export class FullSyncPayloadCache {
  private cached?: { version: string; expiresAt: number; body: Buffer };
  private inflight?: { version: string | undefined; promise: Promise<Buffer> };

  async get(version: string | undefined, load: () => Promise<unknown>): Promise<Buffer> {
    if (version !== undefined && this.cached?.version === version && this.cached.expiresAt > Date.now()) {
      return this.cached.body;
    }
    if (this.inflight && this.inflight.version === version) return this.inflight.promise;

    const promise = (async () => compress(Buffer.from(JSON.stringify({ data: await load() }))))();
    this.inflight = { version, promise };
    try {
      const body = await promise;
      if (version !== undefined && this.inflight?.promise === promise) {
        this.cached = { version, body, expiresAt: Date.now() + TTL_MS };
      }
      return body;
    } finally {
      if (this.inflight?.promise === promise) this.inflight = undefined;
    }
  }

  clear() {
    this.cached = undefined;
    this.inflight = undefined;
  }

  decode(body: Buffer): Promise<Buffer> {
    return decompress(body);
  }
}

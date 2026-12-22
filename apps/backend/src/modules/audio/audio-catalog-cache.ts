/** Keeps one catalogue per process while the distributed version is known. */
export class AudioCatalogCache<T> {
  private cached?: { version: string; expiresAt: number; value: T };
  private inflight?: { version: string; promise: Promise<T> };

  constructor(private readonly ttlMs = 60 * 60 * 1000) {}

  async get(version: string | undefined, load: () => Promise<T>): Promise<T> {
    if (version === undefined) {
      // Avoid retaining data across a cache outage.
      this.cached = undefined;
      this.inflight = undefined;
      return load();
    }
    if (this.cached?.version === version && this.cached.expiresAt > Date.now()) {
      return this.cached.value;
    }
    if (this.inflight?.version === version) return this.inflight.promise;

    const promise = Promise.resolve().then(load);
    this.inflight = { version, promise };
    try {
      const value = await promise;
      if (this.inflight?.promise === promise) {
        this.cached = { version, value, expiresAt: Date.now() + this.ttlMs };
      }
      return value;
    } finally {
      if (this.inflight?.promise === promise) this.inflight = undefined;
    }
  }
}

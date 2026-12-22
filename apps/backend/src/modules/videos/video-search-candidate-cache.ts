export interface VideoSearchCandidates {
  ids: string[];
  degraded: boolean;
}

// Keep only candidate IDs locally. The distributed namespace version controls
// invalidation, and video visibility is checked again when the IDs are hydrated.
export class VideoSearchCandidateCache {
  private readonly entries = new Map<string, { value: VideoSearchCandidates; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<VideoSearchCandidates>>();

  constructor(
    private readonly ttlMs = 30_000,
    private readonly maxEntries = 256,
    private readonly now: () => number = Date.now,
  ) {}

  async getOrLoad(
    version: string,
    key: string,
    load: () => Promise<VideoSearchCandidates>,
  ): Promise<VideoSearchCandidates> {
    const cacheKey = JSON.stringify([version, key]);
    const entry = this.entries.get(cacheKey);
    if (entry && entry.expiresAt > this.now()) {
      this.entries.delete(cacheKey);
      this.entries.set(cacheKey, entry);
      return entry.value;
    }
    if (entry) this.entries.delete(cacheKey);
    const pending = this.inflight.get(cacheKey);
    if (pending) return pending;

    const promise = Promise.resolve().then(load).then((value) => {
      if (!value.degraded && this.ttlMs > 0 && this.maxEntries > 0) {
        this.entries.set(cacheKey, { value, expiresAt: this.now() + this.ttlMs });
        while (this.entries.size > this.maxEntries) {
          const oldest = this.entries.keys().next().value;
          if (oldest === undefined) break;
          this.entries.delete(oldest);
        }
      }
      return value;
    }).finally(() => this.inflight.delete(cacheKey));
    this.inflight.set(cacheKey, promise);
    return promise;
  }
}

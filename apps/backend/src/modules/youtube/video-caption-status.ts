import { BadRequestException } from '@nestjs/common';

export function youtubeCaptionAvailability(item: any): boolean | undefined {
  const flag: unknown = item?.contentDetails?.caption;
  if (flag === 'true' || flag === true) return true;
  if (flag === 'false' || flag === false) return false;
  return undefined;
}

type Status = boolean | null;
type CatalogVideo = { id: string; hasCaptions: boolean | null };

export class VideoCaptionStatusLookup {
  private readonly cache = new Map<string, { value: Status; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<Status>>();
  private readonly recentRequests: number[] = [];

  constructor(
    private readonly catalog: (ids: string[]) => Promise<CatalogVideo[]>,
    private readonly fetch: (ids: string[]) => Promise<Map<string, unknown>>,
    private readonly persist: (id: string, status: boolean) => Promise<unknown>,
    private readonly now = Date.now,
  ) {}

  async lookup(input: unknown): Promise<{ captionsById: Record<string, Status> }> {
    if (!Array.isArray(input) || input.length < 1 || input.length > 50 ||
        input.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id))) {
      throw new BadRequestException('videoIds must contain 1–50 YouTube video IDs.');
    }
    const ids = [...new Set<string>(input)];
    const now = this.now();
    const missing = ids.filter((id) => {
      const cached = this.cache.get(id);
      return (!cached || cached.expiresAt <= now) && !this.pending.has(id);
    });
    if (missing.length > 0 && this.pending.size + missing.length <= 500) {
      // Reserve IDs synchronously so concurrent requests share any overlapping work.
      const batch = this.resolveBatch(missing);
      for (const id of missing) {
        this.pending.set(id, batch.then((result) => {
          const value = result.get(id) ?? null;
          this.pending.delete(id);
          if (this.cache.size >= 5000) {
            const oldest = this.cache.keys().next();
            if (!oldest.done) this.cache.delete(oldest.value);
          }
          const ttl = value === true ? 6 * 60 * 60_000 : value === false ? 10 * 60_000 : 60_000;
          this.cache.set(id, { value, expiresAt: this.now() + ttl });
          return value;
        }));
      }
    }
    const entries = await Promise.all(ids.map(async (id): Promise<[string, Status]> => {
      const inFlight = this.pending.get(id);
      if (inFlight) return [id, await inFlight];
      const cached = this.cache.get(id);
      return [id, cached && cached.expiresAt > now ? cached.value : null];
    }));
    return { captionsById: Object.fromEntries(entries) };
  }

  private async resolveBatch(ids: string[]): Promise<Map<string, Status>> {
    const result = new Map<string, Status>();
    try {
      // Only IDs in our catalog can consume YouTube quota on this public endpoint.
      const known = await this.catalog(ids);
      const recheck = known.filter((row) => row.hasCaptions !== true).map((row) => row.id);
      for (const row of known) if (row.hasCaptions === true) result.set(row.id, true);
      if (recheck.length === 0 || !this.takeProviderBudget()) return result;
      const remote = await this.fetch(recheck);
      const writes: Promise<unknown>[] = [];
      for (const id of recheck) {
        const flag = youtubeCaptionAvailability(remote.get(id));
        if (flag === undefined) continue;
        result.set(id, flag);
        if (flag !== known.find((row) => row.id === id)?.hasCaptions) {
          writes.push(this.persist(id, flag));
        }
      }
      await Promise.allSettled(writes);
    } catch {
      // Missing metadata or an upstream error is unverified, not a confirmed negative.
    }
    return result;
  }

  private takeProviderBudget(): boolean {
    const now = this.now();
    while (this.recentRequests.length && this.recentRequests[0] <= now - 24 * 60 * 60_000) {
      this.recentRequests.shift();
    }
    // Per-process hard ceiling in addition to the existing HTTP rate limiter.
    if (this.recentRequests.length >= 1_000 ||
        this.recentRequests.filter((time) => time > now - 60_000).length >= 10) return false;
    this.recentRequests.push(now);
    return true;
  }
}

import { randomUUID } from 'node:crypto';
import { CacheService } from '../cache/cache.service';

const LEASE_MS = 120_000;
const RETENTION_MS = 24 * 60 * 60_000;
const DEDUP_MS = 7 * RETENTION_MS;
const BURST_WINDOW_MS = 60 * 60_000;
const BURST_MAX = 5;
const MAX_PENDING_BATCHES = 2_000;

export interface PushRecipient {
  id: string;
  userId: string;
}

export interface QueuedVideoPush {
  videoId: string;
  channelId: string;
  expiresAt: number;
  attempt: number;
  payload: Record<string, string>;
  recipients: PushRecipient[];
}

export interface ClaimedVideoPush {
  id: string;
  lease: string;
  job: QueuedVideoPush;
}

// The ready set is also the lease schedule. A crashed worker leaves an item
// due again after its lease expires. All keys are scoped to the app instance.
const ENQUEUE = `
if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
local count = #KEYS - 3
if redis.call('ZCARD', KEYS[1]) + count > tonumber(ARGV[5]) then return -1 end
redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', tonumber(ARGV[1]) - tonumber(ARGV[6]))
if redis.call('ZCARD', KEYS[3]) >= tonumber(ARGV[7]) then return -2 end
redis.call('ZADD', KEYS[3], ARGV[1], ARGV[8])
redis.call('PEXPIRE', KEYS[3], ARGV[6])
for i = 4, #KEYS do
  local arg = 9 + (i - 4) * 2
  redis.call('SET', KEYS[i], ARGV[arg + 1], 'PX', ARGV[2])
  redis.call('ZADD', KEYS[1], ARGV[1], ARGV[arg])
end
redis.call('PEXPIRE', KEYS[1], ARGV[3])
redis.call('SET', KEYS[2], '1', 'PX', ARGV[4])
return count
`;

const DUE = `
return redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[2])
`;

const CLAIM = `
local due = redis.call('ZSCORE', KEYS[1], ARGV[1])
if not due or tonumber(due) > tonumber(ARGV[2]) then return nil end
local job = redis.call('GET', KEYS[2])
if not job then
  redis.call('ZREM', KEYS[1], ARGV[1])
  return nil
end
if not redis.call('SET', KEYS[3], ARGV[3], 'PX', ARGV[4], 'NX') then return nil end
redis.call('ZADD', KEYS[1], tonumber(ARGV[2]) + tonumber(ARGV[4]), ARGV[1])
return job
`;

const SETTLE = `
if redis.call('GET', KEYS[3]) ~= ARGV[2] then return 0 end
if ARGV[3] == '' or tonumber(ARGV[5]) <= 0 then
  redis.call('DEL', KEYS[2])
  redis.call('ZREM', KEYS[1], ARGV[1])
else
  redis.call('SET', KEYS[2], ARGV[3], 'PX', ARGV[5])
  redis.call('ZADD', KEYS[1], ARGV[4], ARGV[1])
end
redis.call('DEL', KEYS[3])
return 1
`;

export class VideoPushQueue {
  constructor(
    private readonly cache: CacheService,
    private readonly instanceId: string,
  ) {}

  private get prefix(): string {
    return `${this.cache.getPrefix()}:video-push:{${encodeURIComponent(this.instanceId)}}`;
  }

  private get ready(): string {
    return `${this.prefix}:ready`;
  }

  private jobKey(id: string): string {
    return `${this.prefix}:job:${id}`;
  }

  private leaseKey(id: string): string {
    return `${this.prefix}:lease:${id}`;
  }

  async enqueue(jobs: QueuedVideoPush[], now: number): Promise<number> {
    if (jobs.length === 0) return 0;
    const { videoId, channelId, expiresAt } = jobs[0];
    const ttl = Math.min(RETENTION_MS, expiresAt - now);
    if (ttl <= 0) return 0;
    const ids = jobs.map((_, i) => `${encodeURIComponent(videoId)}:${i}`);
    const reply = await this.cache.evalQueueScript<number>(
      ENQUEUE,
      [
        this.ready,
        `${this.prefix}:dedup:${encodeURIComponent(videoId)}`,
        `${this.prefix}:burst:${encodeURIComponent(channelId)}`,
        ...ids.map((id) => this.jobKey(id)),
      ],
      [
        now, ttl, RETENTION_MS + LEASE_MS, DEDUP_MS, MAX_PENDING_BATCHES,
        BURST_WINDOW_MS, BURST_MAX, videoId,
        ...jobs.flatMap((job, i) => [ids[i], JSON.stringify(job)]),
      ],
    );
    if (typeof reply !== 'number') throw new Error('Invalid push queue enqueue response');
    return reply;
  }

  async due(now: number, limit: number): Promise<string[]> {
    const reply = await this.cache.evalQueueScript<string[]>(DUE, [this.ready], [now, limit]);
    if (!Array.isArray(reply)) throw new Error('Invalid push queue due response');
    return reply;
  }

  async claim(id: string, now: number): Promise<ClaimedVideoPush | null> {
    const lease = randomUUID();
    const keys = [this.ready, this.jobKey(id), this.leaseKey(id)];
    const raw = await this.cache.evalQueueScript<string>(CLAIM, keys, [id, now, lease, LEASE_MS]);
    if (raw === null) return null;
    let job: QueuedVideoPush;
    try {
      job = JSON.parse(raw) as QueuedVideoPush;
      if (!job || typeof job.videoId !== 'string' || typeof job.channelId !== 'string' ||
          !Number.isFinite(job.expiresAt) || !Number.isInteger(job.attempt) ||
          !job.payload || !Array.isArray(job.recipients)) {
        throw new Error('Invalid push queue job');
      }
    } catch (_) {
      await this.cache.evalQueueScript<number>(SETTLE, keys, [id, lease, '', 0, 0]);
      return null;
    }
    return { id, lease, job };
  }

  async settle(
    claim: ClaimedVideoPush,
    now: number,
    retry?: { job: QueuedVideoPush; dueAt: number },
  ): Promise<boolean> {
    const ttl = retry ? Math.max(0, retry.job.expiresAt - now) : 0;
    const reply = await this.cache.evalQueueScript<number>(
      SETTLE,
      [this.ready, this.jobKey(claim.id), this.leaseKey(claim.id)],
      [claim.id, claim.lease, retry ? JSON.stringify(retry.job) : '', retry?.dueAt ?? 0, ttl],
    );
    if (reply !== 0 && reply !== 1) throw new Error('Invalid push queue settlement response');
    return reply === 1;
  }
}

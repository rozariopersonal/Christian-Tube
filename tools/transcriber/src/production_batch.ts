import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { BatchCompletedItem } from './db.js';

export const PRODUCTION_BATCH_SIZE = 100;

// Keep completed transcripts on the worker's persistent volume until committed.
export class ProductionTranscriptBatch {
  constructor(
    private readonly directory: string,
    private readonly write: (items: BatchCompletedItem[]) => Promise<void>,
  ) {}

  async stage(item: BatchCompletedItem): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const key = createHash('sha256').update(item.videoId).digest('hex');
    const destination = path.join(this.directory, key + '.json');
    const temporary = path.join(this.directory, randomUUID() + '.tmp');
    await fs.writeFile(temporary, JSON.stringify(item), { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, destination);
  }

  async flush(force = false): Promise<void> {
    try {
      await fs.access(this.directory);
    } catch (error: any) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (;;) {
      const files = (await fs.readdir(this.directory)).filter(f => f.endsWith('.json')).sort();
      if (!files.length || (!force && files.length < PRODUCTION_BATCH_SIZE)) return;
      const batch = files.slice(0, PRODUCTION_BATCH_SIZE);
      const items = await Promise.all(batch.map(async file =>
        JSON.parse(await fs.readFile(path.join(this.directory, file), 'utf8')) as BatchCompletedItem));
      await this.write(items);
      // A crash after commit can replay the idempotent upserts.
      await Promise.all(batch.map(file => fs.unlink(path.join(this.directory, file))));
      if (!force) return;
    }
  }
}

export function progressReporter(
  write: (percent: number) => Promise<void>,
  now: () => number = Date.now,
): (percent: number) => Promise<void> {
  let lastPercent = 5;
  let lastTime = now();
  return async percent => {
    const time = now();
    if (percent < lastPercent + 10 || time - lastTime < 60_000) return;
    await write(percent);
    lastPercent = percent;
    lastTime = time;
  };
}

export async function invalidateVideoCache(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const url = env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  const prefix = env.CACHE_PREFIX || ('ct:' + (env.INSTANCE_ID || 'christian_tube'));
  if (!url || !token) return false;
  try {
    const response = await fetch(url + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(['videos', 'video-search'].map(ns => ['INCR', prefix + ':ver:' + ns])),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return false;
    const results = await response.json() as { result?: number; error?: string }[];
    return Array.isArray(results) && results.length === 2 && results.every(r => typeof r.result === 'number' && !r.error);
  } catch {
    return false;
  }
}

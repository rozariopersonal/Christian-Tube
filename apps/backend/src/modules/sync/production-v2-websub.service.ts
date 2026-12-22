import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from './sync.service';
import { parseRelayedWebSubEntries, WebSubEntry } from './websub-relay';
import { IdlePollGate } from '../../services/idle-poll-gate';

type Delivery = {
  videoId: string;
  channelId: string;
  title: string;
  publishedAt: Date;
  revision: number;
  attempts: number;
};

export function verifyWebSubSignature(body: string, signature: string | undefined, secret: string): boolean {
  if (!secret || !signature) return false;
  const match = /^(sha1|sha256)=([a-f0-9]+)$/i.exec(signature);
  if (!match) return false;
  const expected = createHmac(match[1].toLowerCase(), secret).update(body, 'utf8').digest();
  if (match[2].length !== expected.length * 2) return false;
  const actual = Buffer.from(match[2], 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

@Injectable()
export class ProductionV2WebSubService {
  private readonly logger = new Logger(ProductionV2WebSubService.name);
  private draining = false;
  private readonly recoveryPoll = new IdlePollGate();

  constructor(private readonly prisma: PrismaService, private readonly sync: SyncService) {}

  isV2(): boolean {
    return process.env.PRODUCTION_GENERATION === 'v2';
  }

  async validChallenge(mode?: string, topic?: string): Promise<boolean> {
    if (!this.sync.isSyncEnabled() || !['subscribe', 'unsubscribe'].includes(mode || '') || !topic) return false;
    let url: URL;
    try { url = new URL(topic); } catch { return false; }
    const id = url.searchParams.get('channel_id') || '';
    if (url.origin !== 'https://www.youtube.com' || url.username || url.password || url.hash || url.pathname !== '/xml/feeds/videos.xml' ||
        !/^UC[A-Za-z0-9_-]{22}$/.test(id) || [...url.searchParams.keys()].length !== 1) return false;
    return Boolean(await this.prisma.channel.findFirst({ where: { id, isActive: true }, select: { id: true } }));
  }

  verify(body: string, signature?: string): boolean {
    return verifyWebSubSignature(body, signature, process.env.WEB_SUB_V2_SECRET || '');
  }

  async enqueue(body: string): Promise<void> {
    const entries = parseRelayedWebSubEntries(body);
    const channels = await this.prisma.channel.findMany({
      where: { id: { in: [...new Set(entries.map(e => e.channelId))] }, isActive: true },
      select: { id: true },
    });
    const allowed = new Set(channels.map(c => c.id));
    await this.prisma.$transaction(async tx => {
      for (const entry of entries.filter(e => allowed.has(e.channelId))) {
        await tx.$executeRawUnsafe(
          `INSERT INTO "ProductionV2WebSubDelivery" ("videoId", "channelId", title, "publishedAt")
           VALUES ($1, $2, $3, $4)
           ON CONFLICT ("videoId") DO UPDATE SET "channelId" = EXCLUDED."channelId",
             title = EXCLUDED.title, "publishedAt" = EXCLUDED."publishedAt",
             revision = "ProductionV2WebSubDelivery".revision + 1, attempts = 0,
             "nextAttemptAt" = now(), "receivedAt" = now()`,
          entry.videoId, entry.channelId, entry.title.slice(0, 500), entry.publishedAt,
        );
      }
    });
    // Wake the worker on delivery. The interval also recovers retries and
    // deliveries left behind after a restart.
    void this.drain();
  }

  @Interval(300_000)
  async pollRecovery(): Promise<void> {
    if (!this.recoveryPoll.shouldPoll()) return;
    const startedAt = Date.now();
    const processed = await this.drain();
    this.recoveryPoll.record(processed === null ? null : processed > 0, startedAt);
  }

  async drain(): Promise<number | null> {
    if (!this.isV2() || !this.sync.isSyncEnabled() || this.draining) return null;
    this.draining = true;
    let processed = 0;
    let failed = false;
    try {
      for (let i = 0; i < 5; i++) {
        const token = randomUUID();
        const claimed = await this.prisma.$queryRawUnsafe<Delivery[]>(
          `UPDATE "ProductionV2WebSubDelivery" SET "leaseToken" = $1,
             "leaseUntil" = now() + interval '5 minutes'
           WHERE "videoId" IN (
             SELECT "videoId" FROM "ProductionV2WebSubDelivery"
             WHERE "nextAttemptAt" <= now() AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
             ORDER BY "nextAttemptAt" FOR UPDATE SKIP LOCKED LIMIT 1
           ) RETURNING *`, token,
        );
        if (!claimed.length) break;
        processed++;
        const row = claimed[0];
        const entry: WebSubEntry = { ...row, publishedAt: new Date(row.publishedAt) };
        try {
          await this.sync.processQueuedWebSubEntry(entry);
          await this.prisma.productionV2WebSubDelivery.deleteMany({
            where: { videoId: row.videoId, revision: row.revision, leaseToken: token },
          });
        } catch {
          const delay = Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7));
          await this.prisma.productionV2WebSubDelivery.updateMany({
            where: { videoId: row.videoId, revision: row.revision, leaseToken: token },
            data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + delay * 1000) },
          });
          this.logger.warn('WebSub delivery will be retried');
        } finally {
          // A newer event can arrive while the previous revision is being processed.
          await this.prisma.productionV2WebSubDelivery.updateMany({
            where: { videoId: row.videoId, leaseToken: token },
            data: { leaseToken: null, leaseUntil: null },
          });
        }
      }
    } catch {
      failed = true;
      this.logger.warn('WebSub delivery polling failed');
    } finally {
      this.draining = false;
      // Continue a busy queue promptly; the interval covers idle recovery.
      if (processed === 5) setTimeout(() => void this.drain(), 1000).unref();
    }
    return failed ? null : processed;
  }
}

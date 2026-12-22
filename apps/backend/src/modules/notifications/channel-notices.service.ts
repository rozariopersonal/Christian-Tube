import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import type { ContentNotice, Prisma } from '@prisma/client';
import type { Messaging } from 'firebase-admin/messaging';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { audioNoticeScope } from './audio-notices.service';
import { articleNoticeScope } from './article-notices.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { IdlePollGate } from '../../services/idle-poll-gate';

const DAY = 86_400_000;
const BELL_WINDOW = 30 * DAY;
const BATCH = 500;
const MAX_ATTEMPTS = 5;
const TRANSIENT = new Set([
  'messaging/server-unavailable',
  'messaging/internal-error',
  'messaging/quota-exceeded',
  'messaging/message-rate-exceeded',
  'messaging/device-message-rate-exceeded',
]);

const channelLogo = (raw: string | null | undefined) => {
  if (!raw || raw.length > 512) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        ['yt3.ggpht.com', 'yt3.googleusercontent.com', 'i.ytimg.com'].includes(url.hostname)) {
      return url.href;
    }
  } catch {
    // An unavailable logo must not prevent a notification.
  }
  return undefined;
};

const present = (notice: ContentNotice, logo?: string): { id: string; schemaVersion: 1 } & Record<string, string | number> => {
  if (notice.kind === 'article_added') {
    return {
      schemaVersion: 1, id: notice.id, kind: 'article_added', title: 'New article available',
      body: notice.targetName, articleId: notice.targetId, language: notice.articleLanguage!,
      revision: notice.releaseRevision!, publishedAt: notice.publishedAt.toISOString(),
    };
  }
  if (notice.kind === 'audio_added') {
    const [seriesId, trackId] = notice.targetId.split(':');
    return { schemaVersion: 1, id: notice.id, kind: 'audio_added', title: 'New audio available',
      body: notice.targetName, seriesId, trackId, language: notice.articleLanguage!,
      revision: notice.releaseRevision!, publishedAt: notice.publishedAt.toISOString() };
  }
  const added = notice.kind === 'channel_added';
  return {
    schemaVersion: 1 as const,
    id: notice.id,
    kind: added ? 'channel_added' as const : 'channel_removed' as const,
    title: added ? '✨ New channel added' : 'Channel removed',
    ...(added && logo ? { channelThumbnail: logo } : {}),
    body: added ? `${notice.targetName} is now available.` : `${notice.targetName} is no longer available.`,
    channelId: notice.targetId,
    channelName: notice.targetName,
    publishedAt: notice.publishedAt.toISOString(),
  };
};

@Injectable()
export class ChannelNoticesService {
  private readonly logger = new Logger(ChannelNoticesService.name);
  private running = false;
  private articlesRunning = false;
  private lastCleanupAt = 0;
  private readonly channelPoll = new IdlePollGate();
  private readonly articlePoll = new IdlePollGate();

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseAdminService,
    private readonly config: ConfigService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  async list(userId: string) {
    const scope = articleNoticeScope();
    const audioScope = audioNoticeScope();
    const preference = scope || audioScope ? await this.prisma.userPreference.findUnique({
      where: { userId }, select: { languages: true },
    }) : null;
    const languages = preference?.languages ?? [];
    const notices = await this.prisma.contentNotice.findMany({
      where: {
        publishedAt: { gte: new Date(Date.now() - BELL_WINDOW) },
        OR: [
          { kind: 'channel_added' }, { kind: 'channel_removed', followers: { has: userId } },
          ...(scope && languages.length ? [{ kind: 'article_added', articleScope: scope,
            articleLanguage: { in: languages } }] : []),
          ...(audioScope && languages.length ? [{ kind: 'audio_added', articleScope: audioScope,
            articleLanguage: { in: languages } }] : []),
        ],
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    const logos = await this.lookupLogos(notices);
    return notices.map((notice) => present(notice, logos.get(notice.targetId)));
  }

  private async lookupLogos(notices: ContentNotice[]): Promise<Map<string, string>> {
    const ids = [...new Set(notices.filter(n => n.kind === 'channel_added').map(n => n.targetId))];
    const logos = new Map<string, string>();
    if (!ids.length) return logos;
    try {
      const channels = await this.prisma.channel.findMany({
        where: { id: { in: ids } },
        select: { id: true, thumbnail: true },
      });
      for (const channel of channels) {
        const logo = channelLogo(channel.thumbnail);
        if (logo) logos.set(channel.id, logo);
      }
    } catch {
      // Logos are optional; keep the inbox and delivery available.
    }
    return logos;
  }

  revocations() {
    return this.prisma.channelRevocation.findMany({
      select: { channelId: true, removedAt: true },
      orderBy: { channelId: 'asc' },
    });
  }

  private enqueue(
    tx: Prisma.TransactionClient,
    kind: 'channel_added' | 'channel_removed',
    channel: { id: string; name: string },
    followers: string[] = [],
    now = new Date(),
  ) {
    return tx.contentNotice.create({
      data: {
        id: randomUUID(), kind, targetId: channel.id,
        targetName: Array.from(channel.name).slice(0, 120).join(''),
        publishedAt: now, followers, nextAttempt: now,
        expiresAt: new Date(now.getTime() + DAY),
      },
    });
  }

  async recordRemoval(
    tx: Prisma.TransactionClient,
    channel: { id: string; name: string },
    followers: string[],
  ) {
    const removedAt = new Date();
    await tx.channelRevocation.upsert({
      where: { channelId: channel.id },
      create: { channelId: channel.id, removedAt },
      update: { removedAt },
    });
    // Suppress undelivered or stale addition cards after deletion.
    await tx.contentNotice.deleteMany({ where: { targetId: channel.id, kind: 'channel_added' } });
    await this.enqueue(tx, 'channel_removed', channel, followers, removedAt);
  }

  async publishReady() {
    // The normal sync machinery writes lastSyncedAt and verifies each video's
    // public visibility. Older channels never get this new-lifecycle marker.
    const ready = await this.prisma.channel.findMany({
      where: {
        noticePending: true, isActive: true, syncStatus: 'COMPLETED', lastSyncedAt: { not: null },
        videos: { some: { publishedAt: { lte: new Date() }, duration: { notIn: ['', '0:00', '00:00', 'PT0S', 'PT0M0S'] } } },
      },
      select: { id: true, name: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    for (const channel of ready) {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.channel.updateMany({
          where: { id: channel.id, createdAt: channel.createdAt, noticePending: true, isActive: true,
            syncStatus: 'COMPLETED', lastSyncedAt: { not: null },
            videos: { some: { publishedAt: { lte: new Date() }, duration: { notIn: ['', '0:00', '00:00', 'PT0S', 'PT0M0S'] } } },
          },
          data: { noticePending: false },
        });
        if (claimed.count === 1) await this.enqueue(tx, 'channel_added', channel);
      });
    }
    return ready.length;
  }

  @Interval(300_000)
  async pollChannelNotices(): Promise<void> {
    if (!this.channelPoll.shouldPoll()) return;
    const startedAt = Date.now();
    this.channelPoll.record(await this.tick(), startedAt);
  }

  @Interval(300_000)
  async pollArticleNotices(): Promise<void> {
    if (!this.articlePoll.shouldPoll()) return;
    const startedAt = Date.now();
    this.articlePoll.record(await this.dispatchArticles(), startedAt);
  }

  async tick() {
    if (this.running || process.env.CHANNEL_NOTICES_ENABLED === 'false') return null;
    this.running = true;
    try {
      const ready = await this.publishReady();
      const now = new Date();
      if (now.getTime() - this.lastCleanupAt >= DAY) {
        await this.prisma.contentNotice.deleteMany({
          where: { publishedAt: { lt: new Date(now.getTime() - BELL_WINDOW) } },
        });
        this.lastCleanupAt = now.getTime();
      }
      const messaging: Messaging | undefined = this.firebase.getApp()?.messaging();
      if (!messaging) return ready > 0;
      const due = await this.prisma.contentNotice.findMany({
        where: { kind: { in: ['channel_added', 'channel_removed'] }, nextAttempt: { lte: now }, expiresAt: { gt: now } },
        orderBy: { nextAttempt: 'asc' }, take: 5,
      });
      for (const notice of due) await this.deliver(notice, messaging);
      return ready > 0 || due.length > 0;
    } catch {
      this.logger.warn('Channel notices worker failed; scheduled retry will reconcile');
      return null;
    } finally {
      this.running = false;
    }
  }

  // Redis schedules attempts; the durable DB outbox is the source of truth.
  // Reconcile due ids on every tick, including after eviction or outage.
  async dispatchArticles() {
    const scope = articleNoticeScope();
    const audioScope = audioNoticeScope();
    const cache = this.cache;
    if ((!scope && !audioScope) || !cache || !cache.isEnabled() || this.articlesRunning) return null;
    this.articlesRunning = true;
    try {
      const messaging = this.firebase.getApp()?.messaging();
      if (!messaging) return null;
      const now = new Date();
      const due = await this.prisma.contentNotice.findMany({
        where: { OR: [
          ...(scope ? [{ kind: 'article_added', articleScope: scope }] : []),
          ...(audioScope ? [{ kind: 'audio_added', articleScope: audioScope }] : []),
        ], nextAttempt: { lte: now }, expiresAt: { gt: now } },
        orderBy: { nextAttempt: 'asc' }, take: 10,
      });
      for (const notice of due) {
        const queue = cache.getPrefix() + (notice.kind === 'audio_added' ? ':audio-push:ready' : ':article-push:ready');
        // The score also carries the lease. Only its owner can acknowledge.
        const lease = Date.now() + 5 * 60_000;
        const claimed = await cache.evalQueueScript<number>(`
          redis.call('ZADD', KEYS[1], 'NX', ARGV[1], ARGV[2])
          redis.call('PEXPIRE', KEYS[1], 86400000)
          local score = redis.call('ZSCORE', KEYS[1], ARGV[2])
          if tonumber(score) > tonumber(ARGV[1]) then return 0 end
          redis.call('ZADD', KEYS[1], ARGV[3], ARGV[2])
          redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[1]) - 86400000)
          return 1
        `, [queue], [Date.now(), notice.id, lease]);
        if (claimed !== 1) continue;
        await this.deliver(notice, messaging);
        await cache.evalQueueScript<number>(`
          local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
          if score and tonumber(score) == tonumber(ARGV[2]) then
            return redis.call('ZREM', KEYS[1], ARGV[1])
          end
          return 0
        `, [queue], [notice.id, lease]);
      }
      return due.length > 0;
    } catch {
      this.logger.warn('Article notices worker failed; durable outbox will be retried');
      return null;
    } finally {
      this.articlesRunning = false;
    }
  }

  private async deliver(notice: ContentNotice, messaging: Messaging) {
    const lease = new Date(Date.now() + 5 * 60_000);
    const claimed = await this.prisma.contentNotice.updateMany({
      where: { id: notice.id, nextAttempt: notice.nextAttempt },
      data: { nextAttempt: lease },
    });
    if (claimed.count !== 1) return;

    const instanceId = this.config.get<string>('instanceId') || process.env.INSTANCE_ID || 'christian_tube';
    const devices = await this.prisma.userDeviceToken.findMany({
      where: {
        platform: 'android', instanceId, user: { isBlocked: false },
        id: notice.retryIds.length ? { in: notice.retryIds } : { gt: notice.cursor },
        createdAt: { lte: notice.publishedAt },
        ...(notice.kind === 'channel_removed' ? { userId: { in: notice.followers } } : {}),
        ...(notice.kind === 'article_added' || notice.kind === 'audio_added' ? {
          user: { isBlocked: false, preference: { is: { languages: { has: notice.articleLanguage! } } } },
        } : {}),
      },
      select: { id: true, token: true }, orderBy: { id: 'asc' }, take: BATCH,
    });

    // Public additions only. Never render follower-private notices outside the app.
    const nativeTray = instanceId === 'christian_tube' &&
      process.env.CACHE_PREFIX === 'ct:christian_tube_alpha' &&
      notice.kind === 'channel_added' &&
      process.env.ALPHA_NATIVE_TRAY_CHANNEL_ID === notice.targetId;
    const batchEnd = notice.retryIds.length ? notice.batchEnd : devices[devices.length - 1]?.id ?? notice.cursor;
    const batchFull = notice.retryIds.length ? notice.batchFull : devices.length === BATCH;
    let retryIds: string[] = [];
    let accepted = 0;
    if (devices.length) {
      const logos = await this.lookupLogos([notice]);
      const { id, schemaVersion, ...fields } = present(notice, logos.get(notice.targetId));
      try {
        const response = await messaging.sendEachForMulticast({
          tokens: devices.map((device) => device.token),
          data: Object.fromEntries(Object.entries({
            ...fields,
            ...(notice.kind === 'article_added' ? { body: 'Read the latest article in ChristianApp.' } : {}),
            noticeId: id, schemaVersion, type: 'content_notice',
            ...(nativeTray ? { trayRenderer: 'android' } : {}),
          }).map(([name, value]) => [name, String(value)])),
          android: {
            priority: 'high', ttl: DAY,
            ...(nativeTray ? { notification: {
              title: String(fields.title), body: String(fields.body),
              channelId: 'christian_tube_main_channel',
              icon: 'ic_stat_christianapp', tag: `channel-notice:${id}`,
            } } : {}),
          },
        });
        accepted = response.successCount;
        retryIds = devices.filter((_, index) => {
          const error = response.responses[index]?.error;
          return error && TRANSIENT.has(error.code);
        }).map(({ id }) => id);
      } catch {
        retryIds = devices.map(({ id }) => id);
      }
    }

    const attempts = notice.attempts + 1;
    const pause = retryIds.length > 0 && attempts < MAX_ATTEMPTS;
    const updated = await this.prisma.contentNotice.updateMany({
      where: { id: notice.id, nextAttempt: lease },
      data: pause
        ? { attempts, retryIds, batchEnd, batchFull, nextAttempt: new Date(Date.now() + 60_000 * 2 ** (attempts - 1)) }
        : {
            attempts: 0,
            cursor: batchEnd,
            retryIds: [], batchEnd: "", batchFull: false,
            nextAttempt: batchFull ? new Date() : null,
          },
    });
    if (updated.count === 1) {
      this.logger.log(
        `Channel notice ${notice.id}: tray=${nativeTray ? 'android' : 'app'} Firebase accepted=${accepted} retrying=${pause ? retryIds.length : 0} dropped=${devices.length - accepted - (pause ? retryIds.length : 0)}`,
      );
    }
  }
}

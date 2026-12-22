import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import type { Messaging } from 'firebase-admin/messaging';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { ClaimedVideoPush, PushRecipient, QueuedVideoPush, VideoPushQueue } from './video-push-queue';

export interface NewVideoPushPayload {
  id: string;
  title: string;
  channelId?: string | null;
  channelName: string;
  channelThumbnail?: string | null;
  thumbnail?: string | null;
  duration?: string | null;
  publishedAt: Date | string;
  type?: string | null;
  mediaKind?: string | null;
}

const FRESHNESS_WINDOW_MS = 48 * 3600 * 1000;
const DEDUP_TTL_SEC = 7 * 24 * 3600;
const FCM_BATCH_SIZE = 500;
const FCM_RETRY_MIN_MS = 10_000;
const FCM_RETRY_JITTER_MS = 2_000;
// Retry only FCM's explicit temporary server errors. Quota errors require
// different backoff, and unknown transport failures may already be accepted.
const FCM_RETRYABLE_CODES = new Set([
  'messaging/server-unavailable',
  'messaging/internal-error',
]);
const FCM_INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function getFcmErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return typeof error.code === 'string' ? error.code : '';
  }
  return '';
}
const BURST_WINDOW_MS = 3600 * 1000;
const BURST_MAX_PER_CHANNEL = 5;
const QUEUE_LIFETIME_MS = 24 * 60 * 60_000;
const QUEUE_RETRY_MINUTES = [1, 2, 5, 15, 60] as const;
const QUEUE_DRAIN_LIMIT = 10;
const QUEUE_RETRYABLE_CODES = new Set([
  ...FCM_RETRYABLE_CODES,
  'messaging/message-rate-exceeded',
  'messaging/device-message-rate-exceeded',
  'messaging/topics-message-rate-exceeded',
  'messaging/quota-exceeded',
  'app/network-error',
  'app/network-timeout',
]);

@Injectable()
export class VideoPushService {
  private readonly logger = new Logger(VideoPushService.name);
  private readonly channelBurstTimestamps = new Map<string, number[]>();
  private loggedMissingFirebase = false;
  private drainingQueue = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly firebaseAdmin: FirebaseAdminService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  private getInstanceId(): string {
    return (
      this.configService.get<string>('instanceId') ||
      process.env.INSTANCE_ID ||
      'christian_tube'
    );
  }

  private isEnabled(): boolean {
    const syncCfg = this.configService.get<boolean>('youtubeSyncEnabled');
    const syncEnabled =
      syncCfg !== undefined ? syncCfg : process.env.YOUTUBE_SYNC_ENABLED !== 'false';
    if (!syncEnabled) return false;
    return process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED !== 'false';
  }

  private isWithinBurstLimit(channelId: string): boolean {
    const now = Date.now();
    const recent = (this.channelBurstTimestamps.get(channelId) || []).filter(
      (ts) => now - ts < BURST_WINDOW_MS,
    );
    if (recent.length >= BURST_MAX_PER_CHANNEL) {
      this.channelBurstTimestamps.set(channelId, recent);
      return false;
    }
    recent.push(now);
    this.channelBurstTimestamps.set(channelId, recent);
    return true;
  }

  async registerDeviceToken(
    user: { userId: string; email?: string | null },
    params: { token: string; platform?: string; instanceId?: string; supportsNativeVideoTray?: boolean },
  ): Promise<{ status: string }> {
    const cleanToken = (params?.token || '').trim();
    if (!cleanToken) {
      return { status: 'ignored' };
    }

    const platform = (params?.platform || 'android').trim().toLowerCase();
    const instanceId = (params?.instanceId || this.getInstanceId()).trim();

    await this.prisma.user.upsert({
      where: { id: user.userId },
      update: {},
      create: {
        id: user.userId,
        email: user.email || `${user.userId}@user.local`,
      },
    });

    await this.prisma.userDeviceToken.upsert({
      where: { token: cleanToken },
      update: {
        userId: user.userId,
        platform,
        instanceId,
        supportsNativeVideoTray: params?.supportsNativeVideoTray === true,
      },
      create: {
        userId: user.userId,
        token: cleanToken,
        platform,
        instanceId,
        supportsNativeVideoTray: params?.supportsNativeVideoTray === true,
      },
    });

    this.logger.log(
      `Registered ${platform} FCM token for user ${user.userId} (instance ${instanceId})`,
    );
    return { status: 'registered' };
  }

  async unregisterDeviceToken(userId: string, token: string): Promise<{ status: string }> {
    const cleanToken = (token || '').trim();
    if (!cleanToken) {
      return { status: 'ignored' };
    }
    await this.prisma.userDeviceToken.deleteMany({
      where: { userId, token: cleanToken },
    });
    return { status: 'unregistered' };
  }

  async getUserNotifications(
    userId: string,
    limit = 40,
    includeReadState = true,
  ): Promise<{
    items: Array<{
      videoId: string;
      title: string;
      thumbnail: string | null;
      duration: string | null;
      publishedAt: string;
      type: string;
      mediaKind: string;
      channelId: string | null;
      channelName: string;
      channelThumbnail: string | null;
      route: string;
      isRead: boolean;
    }>;
    unreadCount: number;
  }> {
    const subRows = await this.prisma.channelSubscription.findMany({
      where: { userId, isActive: true },
      select: { channelId: true },
    });
    const channelIds = subRows.map((s) => s.channelId).filter(Boolean);
    if (channelIds.length === 0) {
      return { items: [], unreadCount: 0 };
    }

    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const take = Math.min(Math.max(limit || 40, 1), 60);
    const videos = await this.prisma.video.findMany({
      where: {
        channelId: { in: channelIds },
        publishedAt: { gte: since },
      },
      orderBy: { publishedAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        thumbnail: true,
        duration: true,
        publishedAt: true,
        type: true,
        mediaKind: true,
        channelId: true,
        channelName: true,
        channelThumbnail: true,
      },
    });
    if (videos.length === 0) {
      return { items: [], unreadCount: 0 };
    }

    // Device-local clients get the same inbox without querying read receipts.
    const readRows = includeReadState
      ? await this.prisma.userNotificationRead.findMany({
          where: {
            userId,
            videoId: { in: videos.map((v) => v.id) },
          },
          select: { videoId: true },
        })
      : [];
    const readSet = new Set(readRows.map((r) => r.videoId));

    const items = videos.map((v) => {
      const isShort = v.type === 'SHORT' || v.mediaKind === 'SHORT';
      return {
        videoId: v.id,
        title: v.title,
        thumbnail: v.thumbnail,
        duration: v.duration,
        publishedAt: v.publishedAt.toISOString(),
        type: v.type,
        mediaKind: v.mediaKind,
        channelId: v.channelId,
        channelName: v.channelName,
        channelThumbnail: v.channelThumbnail,
        route: isShort ? `/shorts?id=${v.id}` : `/watch/${v.id}`,
        isRead: readSet.has(v.id),
      };
    });

    const unreadCount = items.filter((item) => !item.isRead).length;
    return { items, unreadCount };
  }

  async markNotificationsRead(
    userId: string,
    params: { videoId?: string; markAll?: boolean },
  ): Promise<{ status: string }> {
    const cleanVideoId = (params?.videoId || '').trim();
    if (cleanVideoId) {
      await this.prisma.userNotificationRead.upsert({
        where: { userId_videoId: { userId, videoId: cleanVideoId } },
        update: { readAt: new Date() },
        create: { userId, videoId: cleanVideoId },
      });
      return { status: 'ok' };
    }

    if (params?.markAll !== false) {
      const { items } = await this.getUserNotifications(userId, 60);
      const unreadIds = items.filter((i) => !i.isRead).map((i) => i.videoId);
      if (unreadIds.length > 0) {
        await this.prisma.userNotificationRead.createMany({
          data: unreadIds.map((videoId) => ({ userId, videoId })),
          skipDuplicates: true,
        });
      }
    }
    return { status: 'ok' };
  }

  private redisQueue(): VideoPushQueue | null {
    const cache = this.cache;
    if (!cache || !cache.isEnabled() || process.env.VIDEO_PUSH_REDIS_QUEUE_ENABLED === 'false') {
      return null;
    }
    return new VideoPushQueue(cache, this.getInstanceId());
  }

  private pushData(video: NewVideoPushPayload, channelId: string, publishedAt: Date): Record<string, string> {
    const isShort = video.type === 'SHORT' || video.mediaKind === 'SHORT';
    return {
      type: 'new_video',
      videoId: video.id,
      channelId,
      channelName: (video.channelName || 'New Video').slice(0, 80),
      title: (video.title || 'Watch now').slice(0, 140),
      mediaKind: isShort ? 'SHORT' : video.mediaKind || 'VIDEO',
      route: isShort ? `/shorts?id=${video.id}` : `/watch/${video.id}`,
      publishedAt: publishedAt.toISOString(),
      ...(video.duration ? { duration: video.duration } : {}),
      ...(video.thumbnail ? { thumbnail: video.thumbnail } : {}),
      ...(video.channelThumbnail ? { channelThumbnail: video.channelThumbnail } : {}),
    };
  }

  private videoMessage(data: Record<string, string>, ttl: number, native: boolean) {
    if (!native) return { data, android: { priority: 'high' as const, ttl } };
    const instanceId = this.getInstanceId();
    const notification = { title: data.channelName || 'New Video', body: data.title || 'Watch now' };
    return {
      data: { ...data, trayRenderer: 'android' },
      notification,
      android: {
        priority: 'high' as const, ttl,
        notification: {
          ...notification, channelId: `${instanceId}_new_videos_channel`,
          ...(instanceId === 'christian_tube' ? { icon: 'ic_stat_christianapp' } : {}),
          tag: `video:${data.videoId}`,
        },
      },
    };
  }

  private eligibleRecipients(channelId: string, ids?: string[]) {
    return this.prisma.userDeviceToken.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        platform: 'android',
        instanceId: this.getInstanceId(),
        user: {
          isBlocked: false,
          subscriptions: { some: { channelId, isActive: true } },
        },
      },
      select: { id: true, token: true, userId: true, supportsNativeVideoTray: true },
    });
  }

  @Interval(15_000)
  async drainVideoPushQueue(): Promise<void> {
    if (this.drainingQueue || !this.isEnabled()) return;
    const queue = this.redisQueue();
    if (!queue) return;
    const app = this.firebaseAdmin.getApp();
    if (!app) {
      if (!this.loggedMissingFirebase) {
        this.loggedMissingFirebase = true;
        this.logger.warn('Firebase Admin is unavailable; queued video pushes will wait until expiry');
      }
      return;
    }
    this.drainingQueue = true;

    try {
      const messaging = app.messaging();
      for (const id of await queue.due(Date.now(), QUEUE_DRAIN_LIMIT)) {
        const claim = await queue.claim(id, Date.now());
        if (!claim) continue;
        try {
          await this.deliverQueuedPush(queue, claim, messaging);
        } catch (_) {
          // A dependency failed or acknowledgment was uncertain. The lease
          // allows recovery after a restart; do not delete the pending job.
          this.logger.warn(`Video push lease will recover after a worker error for ${claim.job.videoId}`);
        }
      }
    } catch (_) {
      this.logger.warn('Could not drain the Redis video push queue');
    } finally {
      this.drainingQueue = false;
    }
  }

  private async deliverQueuedPush(
    queue: VideoPushQueue,
    claim: ClaimedVideoPush,
    messaging: Messaging,
  ): Promise<void> {
    const job = claim.job;
    if (job.expiresAt <= Date.now()) {
      await queue.settle(claim, Date.now());
      return;
    }

    // Check eligibility again so a logout, unsubscribe or token reassignment
    // cannot make an old job push to the wrong account.
    const channel = await this.prisma.channel.findUnique({
      where: { id: job.channelId },
      select: { isActive: true },
    });
    const original = new Map(job.recipients.map(({ id, userId }) => [id, userId]));
    const rows = channel?.isActive
      ? await this.eligibleRecipients(job.channelId, [...original.keys()])
      : [];
    const recipients = rows.filter((row) => original.get(row.id) === row.userId && row.token);
    if (recipients.length === 0) {
      await queue.settle(claim, Date.now());
      return;
    }

    const retry: PushRecipient[] = [];
    const dead: { id: string; token: string; userId: string }[] = [];
    let accepted = 0;
    let failed = 0;
    for (const native of [false, true]) {
      const group = recipients.filter(row => Boolean(row.supportsNativeVideoTray) === native);
      if (!group.length) continue;
      try {
        const response = await messaging.sendEachForMulticast({
          tokens: group.map((row) => row.token),
          ...this.videoMessage(job.payload, Math.max(0, job.expiresAt - Date.now()), native),
        });
        for (const [i, row] of group.entries()) {
          const result = response.responses[i];
          const code = getFcmErrorCode(result?.error);
          if (result?.success) accepted++;
          else if (QUEUE_RETRYABLE_CODES.has(code)) retry.push({ id: row.id, userId: row.userId });
          else {
            failed++;
            if (FCM_INVALID_TOKEN_CODES.has(code)) dead.push(row);
          }
        }
      } catch (error: unknown) {
        const code = getFcmErrorCode(error);
        if (QUEUE_RETRYABLE_CODES.has(code)) {
          retry.push(...group.map(({ id, userId }) => ({ id, userId })));
        } else {
          failed += group.length;
          this.logger.warn(`Non-retryable FCM send error for ${job.videoId}: ${code || 'unclassified'}`);
        }
      }
    }

    const now = Date.now();
    const delay = QUEUE_RETRY_MINUTES[job.attempt];
    const dueAt = delay === undefined ? job.expiresAt :
      now + delay * 60_000 + Math.floor(Math.random() * 5_000);
    const scheduled = retry.length > 0 && dueAt < job.expiresAt;
    const settled = await queue.settle(claim, now, scheduled
      ? { job: { ...job, attempt: job.attempt + 1, recipients: retry }, dueAt }
      : undefined);
    if (!settled) {
      this.logger.warn(`Video push acknowledgment lost its Redis lease for ${job.videoId}`);
      return;
    }
    this.logger.log(
      `Video push for ${job.videoId}: ${accepted} accepted by FCM, ${scheduled ? retry.length : 0} retrying, ${failed + (scheduled ? 0 : retry.length)} dropped`,
    );
    if (dead.length > 0) {
      await this.prisma.userDeviceToken.deleteMany({ where: { OR: dead } }).catch(() => {});
    }
  }

  async notifyNewVideoIfEligible(
    video: NewVideoPushPayload,
    options: { fullSync?: boolean; requireDurableQueue?: boolean } = {},
  ): Promise<void> {
    if (!this.isEnabled()) return;
    if (options.fullSync) return;
    if (!video?.id || !video?.channelId) return;

    const pubDate =
      video.publishedAt instanceof Date ? video.publishedAt : new Date(video.publishedAt);
    if (Number.isNaN(pubDate.getTime())) return;
    if (Date.now() - pubDate.getTime() > FRESHNESS_WINDOW_MS) return;

    const queue = this.redisQueue();
    const app = this.firebaseAdmin.getApp();
    if (!app && !queue && !options.requireDurableQueue) {
      if (!this.loggedMissingFirebase) {
        this.loggedMissingFirebase = true;
        this.logger.warn(
          'Skipping video push notifications: Firebase Admin is not configured (FIREBASE_SERVICE_ACCOUNT_JSON missing or invalid)',
        );
      }
      return;
    }

    const channel = await this.prisma.channel.findUnique({
      where: { id: video.channelId },
      select: { isActive: true },
    });
    if (!channel?.isActive) return;

    if (queue || options.requireDurableQueue) {
      const rows = await this.eligibleRecipients(video.channelId);
      const recipients = rows.filter((row) => row.token).map(({ id, userId }) => ({ id, userId }));
      if (recipients.length === 0) {
        this.logger.log(`Skipping video push for ${video.id}: no eligible Android devices`);
        return;
      }
      if (!queue) throw new Error('Durable video push queue unavailable');
      const now = Date.now();
      const expiresAt = Math.min(now + QUEUE_LIFETIME_MS, pubDate.getTime() + FRESHNESS_WINDOW_MS);
      const payload = this.pushData(video, video.channelId, pubDate);
      const jobs: QueuedVideoPush[] = [];
      for (let offset = 0; offset < recipients.length; offset += FCM_BATCH_SIZE) {
        jobs.push({
          videoId: video.id,
          channelId: video.channelId,
          expiresAt,
          attempt: 0,
          payload,
          recipients: recipients.slice(offset, offset + FCM_BATCH_SIZE),
        });
      }
      try {
        const count = await queue.enqueue(jobs, now);
        if (count > 0) {
          this.logger.log(`Queued video push for ${video.id}: ${count} batch(es)`);
          void this.drainVideoPushQueue();
        } else if (count < 0) {
          if (options.requireDurableQueue && count !== -2) {
            throw new Error('Durable video push queue is full');
          }
          this.logger.warn(`Video push skipped for ${video.id}: ${count === -2 ? 'channel burst cap' : 'queue capacity'}`);
        }
      } catch (error) {
        if (options.requireDurableQueue) throw error;
        // The write may have committed even if the response was lost. Do not
        // send directly and risk duplicating those queued notifications.
        this.logger.warn(`Could not confirm Redis video push enqueue for ${video.id}`);
      }
      return;
    }

    if (!app) return;

    if (this.cache) {
      const prefix = this.cache.getPrefix();
      const acquired = await this.cache.setNxEx(
        `${prefix}:notif:video:${video.id}`,
        '1',
        DEDUP_TTL_SEC,
      );
      if (!acquired) return;
    }

    if (!this.isWithinBurstLimit(video.channelId)) {
      this.logger.warn(
        `Burst limit reached for channel ${video.channelId}; skipping push for ${video.id}`,
      );
      return;
    }

    const instanceId = this.getInstanceId();
    const tokenRows = await this.prisma.userDeviceToken.findMany({
      where: {
        platform: 'android',
        instanceId,
        user: {
          isBlocked: false,
          subscriptions: {
            some: {
              channelId: video.channelId,
              isActive: true,
            },
          },
        },
      },
      select: { token: true, supportsNativeVideoTray: true },
    });

    const nativeTokens = new Set(tokenRows.filter(row => row.supportsNativeVideoTray).map(row => row.token));
    const tokens = Array.from(new Set(tokenRows.map((r) => r.token).filter(Boolean)));
    if (tokens.length === 0) {
      this.logger.log(
        `Skipping push for ${video.id} (channel ${video.channelId}, instance ${instanceId}): 0 matching subscribed Android tokens`,
      );
      return;
    }

    const messaging = app.messaging();
    const deadTokens: string[] = [];
    let sentCount = 0;
    let failedCount = 0;
    const data = this.pushData(video, video.channelId, pubDate);
    const retryTokens: string[] = [];

    const sendBatch = async (batch: string[], canRetry: boolean) => {
      try {
        const response = await messaging.sendEachForMulticast({
          ...this.videoMessage(data, QUEUE_LIFETIME_MS, nativeTokens.has(batch[0])),
          tokens: batch,
        });

        for (const [i, token] of batch.entries()) {
          const result = response.responses[i];
          if (result?.success) {
            sentCount++;
          } else {
            const code = getFcmErrorCode(result?.error);
            if (canRetry && FCM_RETRYABLE_CODES.has(code)) {
              retryTokens.push(token);
              continue;
            }
            failedCount++;
            if (FCM_INVALID_TOKEN_CODES.has(code)) deadTokens.push(token);
          }
        }
      } catch (error: unknown) {
        const code = getFcmErrorCode(error);
        if (canRetry && FCM_RETRYABLE_CODES.has(code)) {
          retryTokens.push(...batch);
          return;
        }
        failedCount += batch.length;
        this.logger.warn(`Video FCM multicast failed for ${video.id}: ${code || 'unknown error'}`);
      }
    };

    const sendGroups = async (items: string[], canRetry: boolean) => {
      for (const native of [false, true]) {
        const group = items.filter(token => nativeTokens.has(token) === native);
        for (let offset = 0; offset < group.length; offset += FCM_BATCH_SIZE) {
          await sendBatch(group.slice(offset, offset + FCM_BATCH_SIZE), canRetry);
        }
      }
    };
    await sendGroups(tokens, true);

    if (retryTokens.length > 0) {
      this.logger.log(
        `Retrying video push for ${video.id}: ${retryTokens.length} temporary FCM failure(s)`,
      );
      const delay = FCM_RETRY_MIN_MS + Math.floor(Math.random() * FCM_RETRY_JITTER_MS);
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
      await sendGroups(retryTokens, false);
    }

    this.logger.log(
      `Video push for ${video.id} (channel ${video.channelId}): ${sentCount} sent, ${failedCount} failed (${tokens.length} token(s))`,
    );

    if (deadTokens.length > 0) {
      await this.prisma.userDeviceToken
        .deleteMany({ where: { token: { in: deadTokens } } })
        .catch(() => {});
      this.logger.log(`Pruned ${deadTokens.length} dead Android FCM token(s)`);
    }
  }
}

import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { FirebaseAdminService } from './firebase-admin.service';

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

@Injectable()
export class VideoPushService {
  private readonly logger = new Logger(VideoPushService.name);
  private readonly channelBurstTimestamps = new Map<string, number[]>();
  private loggedMissingFirebase = false;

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
    params: { token: string; platform?: string; instanceId?: string },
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
      },
      create: {
        userId: user.userId,
        token: cleanToken,
        platform,
        instanceId,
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

    const readRows = await this.prisma.userNotificationRead.findMany({
      where: {
        userId,
        videoId: { in: videos.map((v) => v.id) },
      },
      select: { videoId: true },
    });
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

  async notifyNewVideoIfEligible(
    video: NewVideoPushPayload,
    options: { fullSync?: boolean } = {},
  ): Promise<void> {
    if (!this.isEnabled()) return;
    if (options.fullSync) return;
    if (!video?.id || !video?.channelId) return;

    const pubDate =
      video.publishedAt instanceof Date ? video.publishedAt : new Date(video.publishedAt);
    if (Number.isNaN(pubDate.getTime())) return;
    if (Date.now() - pubDate.getTime() > FRESHNESS_WINDOW_MS) return;

    const app = this.firebaseAdmin.getApp();
    if (!app) {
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
      select: { token: true },
    });

    const tokens = Array.from(new Set(tokenRows.map((r) => r.token).filter(Boolean)));
    if (tokens.length === 0) {
      this.logger.log(
        `Skipping push for ${video.id} (channel ${video.channelId}, instance ${instanceId}): 0 matching subscribed Android tokens`,
      );
      return;
    }

    const isShort = video.type === 'SHORT' || video.mediaKind === 'SHORT';
    const route = isShort ? `/shorts?id=${video.id}` : `/watch/${video.id}`;
    const messaging = app.messaging();
    const deadTokens: string[] = [];
    let sentCount = 0;
    let failedCount = 0;

    const message = {
      data: {
        type: 'new_video',
        videoId: video.id,
        channelId: video.channelId,
        channelName: (video.channelName || 'New Video').slice(0, 80),
        title: (video.title || 'Watch now').slice(0, 140),
        mediaKind: isShort ? 'SHORT' : video.mediaKind || 'VIDEO',
        route,
        publishedAt: pubDate.toISOString(),
        ...(video.duration ? { duration: video.duration } : {}),
        ...(video.thumbnail ? { thumbnail: video.thumbnail } : {}),
        ...(video.channelThumbnail
          ? { channelThumbnail: video.channelThumbnail }
          : {}),
      },
      android: {
        priority: 'high' as const,
        ttl: 86400 * 1000,
      },
    };
    const retryTokens: string[] = [];

    const sendBatch = async (batch: string[], canRetry: boolean) => {
      try {
        const response = await messaging.sendEachForMulticast({
          ...message,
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

    for (let offset = 0; offset < tokens.length; offset += FCM_BATCH_SIZE) {
      await sendBatch(tokens.slice(offset, offset + FCM_BATCH_SIZE), true);
    }

    if (retryTokens.length > 0) {
      this.logger.log(
        `Retrying video push for ${video.id}: ${retryTokens.length} temporary FCM failure(s)`,
      );
      const delay = FCM_RETRY_MIN_MS + Math.floor(Math.random() * FCM_RETRY_JITTER_MS);
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
      for (let offset = 0; offset < retryTokens.length; offset += FCM_BATCH_SIZE) {
        await sendBatch(retryTokens.slice(offset, offset + FCM_BATCH_SIZE), false);
      }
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

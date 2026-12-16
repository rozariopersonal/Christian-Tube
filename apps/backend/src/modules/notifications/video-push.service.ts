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
  thumbnail?: string | null;
  publishedAt: Date | string;
  type?: string | null;
  mediaKind?: string | null;
}

const FRESHNESS_WINDOW_MS = 48 * 3600 * 1000;
const DEDUP_TTL_SEC = 7 * 24 * 3600;
const FCM_BATCH_SIZE = 500;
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
    const route = isShort ? '/shorts' : `/watch/${video.id}`;
    const channelIdAndroid = `${instanceId}_new_videos_channel`;
    const messaging = app.messaging();
    const deadTokens: string[] = [];
    let sentCount = 0;
    let failedCount = 0;

    for (let offset = 0; offset < tokens.length; offset += FCM_BATCH_SIZE) {
      const batch = tokens.slice(offset, offset + FCM_BATCH_SIZE);
      try {
        const response = await messaging.sendEachForMulticast({
          tokens: batch,
          notification: {
            title: (video.channelName || 'New Video').slice(0, 80),
            body: (video.title || 'Watch now').slice(0, 140),
            ...(video.thumbnail ? { imageUrl: video.thumbnail } : {}),
          },
          data: {
            type: 'new_video',
            videoId: video.id,
            channelId: video.channelId,
            mediaKind: isShort ? 'SHORT' : video.mediaKind || 'VIDEO',
            route,
            ...(video.thumbnail ? { thumbnail: video.thumbnail } : {}),
          },
          android: {
            priority: 'high',
            ttl: 86400 * 1000,
            notification: {
              channelId: channelIdAndroid,
              clickAction: 'FLUTTER_NOTIFICATION_CLICK',
              ...(video.thumbnail ? { imageUrl: video.thumbnail } : {}),
            },
          },
        });

        if (response?.responses) {
          for (let i = 0; i < response.responses.length; i++) {
            const r = response.responses[i];
            if (r.success) {
              sentCount++;
            } else {
              failedCount++;
              if (r.error?.code) {
                const code = String(r.error.code);
                if (
                  code.includes('registration-token-not-registered') ||
                  code.includes('invalid-registration-token')
                ) {
                  deadTokens.push(batch[i]);
                }
              }
            }
          }
        }
      } catch (err: any) {
        failedCount += batch.length;
        this.logger.warn(`Video FCM multicast failed: ${err?.message || err}`);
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

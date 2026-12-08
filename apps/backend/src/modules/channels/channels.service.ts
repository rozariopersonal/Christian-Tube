import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import axios from 'axios';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from '../sync/sync.service';
import { CacheService } from '../cache/cache.service';
import { VideoVectorService } from '../video-vector/video-vector.service';
import { AdminPushService } from '../admin-audio-processor/admin-push.service';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly syncService: SyncService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly videoVector?: VideoVectorService,
    @Optional() private readonly push?: AdminPushService,
  ) {}

  isAdmin(email?: string): boolean {
    if (!email) return false;
    const adminEmails = this.configService.get<string[]>('adminEmails') || [];
    return adminEmails.includes(email.trim().toLowerCase());
  }

  async findAll(type?: 'VIDEO' | 'SHORT' | 'ALL') {
    if (this.cache) {
      return this.cache.getOrSet('channels', `list:${type || 'ALL'}`, 86400, () =>
        this.findAllUncached(type),
      );
    }
    return this.findAllUncached(type);
  }

  private async findAllUncached(type?: 'VIDEO' | 'SHORT' | 'ALL') {
    const channels = await this.prisma.channel.findMany({
      where: { isActive: true },
      include: {
        _count: {
          select: { videos: true },
        },
        videos: {
          where: { type: 'SHORT' },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });

    const mapped = channels.map((c: any) => ({
      ...c,
      videoCount: c._count?.videos ?? 0,
      hasShorts: Array.isArray(c.videos) && c.videos.length > 0,
    }));

    if (type === 'SHORT') {
      return mapped.filter((c) => c.hasShorts);
    }
    if (type === 'VIDEO') {
      return mapped.filter((c) => c.videoCount > 0);
    }
    return mapped;
  }

  async findAllAdmin() {
    const channels = await this.prisma.channel.findMany({
      include: {
        _count: {
          select: { videos: true },
        },
        videos: {
          where: { type: 'SHORT' },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });

    return channels.map((c: any) => ({
      ...c,
      videoCount: c._count?.videos ?? 0,
      hasShorts: Array.isArray(c.videos) && c.videos.length > 0,
    }));
  }

  async findOne(id: string) {
    if (this.cache) {
      return this.cache.getOrSet('channels', `detail:${id}`, 86400, () =>
        this.findOneUncached(id),
      );
    }
    return this.findOneUncached(id);
  }

  private async findOneUncached(id: string) {
    const channel = await this.prisma.channel.findUnique({
      where: { id },
      include: {
        _count: {
          select: { videos: true },
        },
      },
    });

    if (!channel) {
      throw new NotFoundException('Channel not found');
    }

    return {
      ...channel,
      videoCount: channel._count.videos,
    };
  }

  async resolveChannelInfo(input: string): Promise<{
    id: string;
    name: string;
    thumbnail: string | null;
    description: string | null;
    subscriberCount: string | null;
    handle?: string | null;
  } | null> {
    let clean = input.trim().replace(/^https?:\/\/m\.youtube\.com/i, 'https://www.youtube.com');
    if (!clean) return null;

    let handle: string | null = null;
    let explicitId: string | null = null;
    let customPath: string | null = null;

    if (clean.includes('youtube.com/channel/')) {
      explicitId = clean.split('youtube.com/channel/')[1].split('/')[0].split('?')[0].split('#')[0];
    } else if (clean.includes('youtube.com/@')) {
      handle = clean.split('youtube.com/@')[1].split('/')[0].split('?')[0].split('#')[0];
    } else if (clean.includes('youtube.com/c/')) {
      customPath = `c/${clean.split('youtube.com/c/')[1].split('/')[0].split('?')[0].split('#')[0]}`;
      handle = customPath.substring(2);
    } else if (clean.includes('youtube.com/user/')) {
      customPath = `user/${clean.split('youtube.com/user/')[1].split('/')[0].split('?')[0].split('#')[0]}`;
      handle = customPath.substring(5);
    } else if (clean.startsWith('@')) {
      handle = clean.substring(1).split('/')[0].split('?')[0].split('#')[0];
    } else if (clean.startsWith('UC') && clean.length >= 20) {
      explicitId = clean.split('/')[0].split('?')[0].split('#')[0];
    } else if (!clean.startsWith('http')) {
      handle = clean.split('/')[0].split('?')[0].split('#')[0];
    }

    const apiKey = this.configService.get<string>('youtubeApiKey');
    if (apiKey) {
      try {
        let endpoint = `https://www.googleapis.com/youtube/v3/channels?key=${apiKey}&part=snippet,statistics`;
        if (handle) {
          endpoint += `&forHandle=${encodeURIComponent(handle)}`;
        } else if (explicitId) {
          endpoint += `&id=${encodeURIComponent(explicitId)}`;
        }
        const res = await axios.get(endpoint, { timeout: 8000 });
        if (res.data?.items?.length > 0) {
          const item = res.data.items[0];
          return {
            id: item.id,
            name: item.snippet?.title || handle || explicitId || 'Channel',
            handle: item.snippet?.customUrl || (handle ? `@${handle}` : null),
            description: item.snippet?.description || null,
            thumbnail: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || null,
            subscriberCount: item.statistics?.subscriberCount ? String(item.statistics.subscriberCount) : null,
          };
        }
      } catch (e: any) {
        this.logger.warn(`YouTube API channel resolution failed: ${e.message}`);
      }
    }

    // Scrape fallback from YouTube public page
    try {
      const targetUrl = customPath
        ? `https://www.youtube.com/${customPath}`
        : handle
          ? `https://www.youtube.com/@${encodeURIComponent(handle)}`
          : `https://www.youtube.com/channel/${encodeURIComponent(explicitId || clean)}`;

      const res = await axios.get(targetUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        timeout: 10000,
      });

      const html = res.data;
      if (typeof html === 'string') {
        const idMatch =
          html.match(/itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{22})"/i) ||
          html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/i) ||
          html.match(/https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{22})/i);

        const channelId = idMatch ? idMatch[1] : explicitId || (handle ? `@${handle}` : clean);

        const titleMatch =
          html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
          html.match(/<title>([^<]+)<\/title>/i);
        let name = titleMatch ? titleMatch[1].replace(' - YouTube', '').trim() : handle || 'YouTube Channel';

        const thumbMatch =
          html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
          html.match(/"avatar":{"thumbnails":\[{"url":"([^"]+)"/i);
        const thumbnail = thumbMatch ? thumbMatch[1] : null;

        const descMatch =
          html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i) ||
          html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
        const description = descMatch ? descMatch[1] : null;

        return {
          id: channelId,
          name,
          handle: handle ? `@${handle}` : null,
          thumbnail,
          description,
          subscriberCount: null,
        };
      }
    } catch (err: any) {
      this.logger.warn(`Web fallback channel resolution error: ${err.message}`);
    }

    return {
      id: explicitId || (handle ? `@${handle}` : clean),
      name: handle || clean,
      handle: handle ? `@${handle}` : null,
      thumbnail: null,
      description: null,
      subscriberCount: null,
    };
  }

  private async fetchRemoteYouTubeChannels(q: string): Promise<any[]> {
    const remoteResults: any[] = [];
    const seenIds = new Set<string>();

    // 1. If query is a URL or handle or UC ID, resolve directly
    if (
      q.startsWith('@') ||
      (q.startsWith('UC') && q.length >= 20) ||
      q.includes('youtube.com') ||
      q.includes('youtu.be')
    ) {
      const resolved = await this.resolveChannelInfo(q);
      if (resolved) {
        remoteResults.push({
          ...resolved,
          subscriberCount: resolved.subscriberCount ? parseInt(resolved.subscriberCount, 10) || null : null,
        });
        seenIds.add(resolved.id);
      }
    }

    // 2. Try YouTube Data API v3 if key exists
    const apiKey = this.configService.get<string>('youtubeApiKey');
    if (apiKey) {
      try {
        const searchUrl = `https://www.googleapis.com/youtube/v3/search?key=${apiKey}&q=${encodeURIComponent(q)}&type=channel&part=snippet&maxResults=15`;
        const searchRes = await axios.get(searchUrl, { timeout: 8000 });
        const items = searchRes.data?.items || [];

        if (items.length > 0) {
          const channelIds = items
            .map((it: any) => it.snippet?.channelId || it.id?.channelId)
            .filter(Boolean)
            .join(',');

          const detailsUrl = `https://www.googleapis.com/youtube/v3/channels?key=${apiKey}&id=${channelIds}&part=snippet,statistics`;
          const detailsRes = await axios.get(detailsUrl, { timeout: 8000 });
          const detailMap = new Map<string, any>();
          for (const d of detailsRes.data?.items || []) {
            detailMap.set(d.id, d);
          }

          for (const it of items) {
            const id = it.snippet?.channelId || it.id?.channelId;
            if (!id || seenIds.has(id)) continue;
            seenIds.add(id);

            const detail = detailMap.get(id);
            const snippet = detail?.snippet || it.snippet;
            const stats = detail?.statistics;

            remoteResults.push({
              id,
              name: snippet?.title || 'Channel',
              handle: snippet?.customUrl || null,
              description: snippet?.description || null,
              thumbnail:
                snippet?.thumbnails?.high?.url ||
                snippet?.thumbnails?.medium?.url ||
                snippet?.thumbnails?.default?.url ||
                null,
              subscriberCount: stats?.subscriberCount ? parseInt(stats.subscriberCount, 10) : null,
              videoCount: stats?.videoCount ? parseInt(stats.videoCount, 10) : null,
            });
          }
        }
      } catch (e: any) {
        this.logger.warn(`YouTube Data API search failed: ${e.message}`);
      }
    }

    // 3. If remote YouTube search yielded nothing, attempt web search resolution on YouTube
    // (Never blocked by local DB matches.)
    if (remoteResults.length === 0) {
      try {
        const webSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAg%253D%253D`;
        const res = await axios.get(webSearchUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          timeout: 8000,
        });

        const html = res.data;
        if (typeof html === 'string') {
          const jsonMatch =
            html.match(/var ytInitialData = ({[\s\S]*?});<\/script>/) ||
            html.match(/window\["ytInitialData"\]\s*=\s*({[\s\S]*?});/);
          if (jsonMatch) {
            const data = JSON.parse(jsonMatch[1]);
            const contents =
              data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
                ?.itemSectionRenderer?.contents || [];

            for (const item of contents) {
              const chRenderer = item.channelRenderer;
              if (chRenderer) {
                const id = chRenderer.channelId;
                if (id && !seenIds.has(id)) {
                  seenIds.add(id);
                  const title = chRenderer.title?.simpleText || 'Channel';
                  const thumb = chRenderer.thumbnail?.thumbnails?.[0]?.url || null;
                  const desc = chRenderer.descriptionSnippet?.runs?.map((r: any) => r.text).join('') || null;

                  remoteResults.push({
                    id,
                    name: title,
                    handle: chRenderer.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || null,
                    thumbnail: thumb ? (thumb.startsWith('//') ? `https:${thumb}` : thumb) : null,
                    description: desc,
                    subscriberCount: null,
                    videoCount: null,
                  });
                }
              }
            }
          }
        }
      } catch (err: any) {
        this.logger.warn(`Web YouTube search scraper error: ${err.message}`);
      }
    }

    return remoteResults;
  }

  async searchYouTube(query: string) {
    const q = (query || '').trim();
    if (q.length < 2) return [];

    // Cache only non-empty remote YouTube results (10 min TTL) so transient empty
    // responses are never cached and `isExisting` is always computed fresh.
    const cacheKey = `ytsearch:${q.toLowerCase()}`;
    const remoteResults = this.cache
      ? ((await this.cache.getOrSet<any[] | null>('channels', cacheKey, 600, async () => {
          const found = await this.fetchRemoteYouTubeChannels(q);
          return found.length > 0 ? found : null;
        })) ?? [])
      : await this.fetchRemoteYouTubeChannels(q);

    // Dynamically check which remote channels already exist in Postgres
    const existingIdSet = new Set<string>();
    const remoteIds = remoteResults.map((r) => r.id).filter(Boolean);
    if (remoteIds.length > 0) {
      try {
        const existingRows = await this.prisma.channel.findMany({
          where: { id: { in: remoteIds } },
          select: { id: true },
        });
        for (const row of existingRows) {
          existingIdSet.add(row.id);
        }
      } catch (_) {}
    }

    const results: any[] = [];
    const seenIds = new Set<string>();

    for (const r of remoteResults) {
      if (!r?.id || seenIds.has(r.id)) continue;
      seenIds.add(r.id);
      results.push({
        ...r,
        isExisting: existingIdSet.has(r.id),
      });
    }

    // Merge matching local database channels (marked isExisting: true)
    try {
      const localChannels = await this.prisma.channel.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { id: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        },
        include: { _count: { select: { videos: true } } },
        take: 10,
      });

      for (const lc of localChannels) {
        if (!seenIds.has(lc.id)) {
          seenIds.add(lc.id);
          results.push({
            id: lc.id,
            name: lc.name,
            handle: null,
            description: lc.description,
            thumbnail: lc.thumbnail,
            subscriberCount: lc.subscriberCount ? parseInt(lc.subscriberCount, 10) : null,
            videoCount: lc._count?.videos ?? 0,
            isExisting: true,
          });
        }
      }
    } catch (_) {}

    // If still empty, synthesize a neutral direct-submission card
    if (results.length === 0) {
      const handle = q.startsWith('@') ? q : `@${q.replace(/\s+/g, '')}`;
      results.push({
        id: handle,
        name: q,
        handle,
        thumbnail: null,
        description: 'Direct channel submission (unverified handle)',
        subscriberCount: null,
        isExisting: false,
        isSynthetic: true,
      });
    }

    return results;
  }

  async addChannel(data: {
    channelUrl: string;
    name?: string;
    category?: string;
    language?: string;
    adminEmail?: string;
  }) {
    const rawUrl = (data.channelUrl || '').trim();
    if (!rawUrl) {
      throw new BadRequestException('Channel URL or ID is required');
    }

    const resolved = await this.resolveChannelInfo(rawUrl);
    const channelId = resolved?.id || rawUrl;
    const channelName = data.name || resolved?.name || channelId;
    const thumbnail = resolved?.thumbnail || null;
    const description = resolved?.description || null;
    const subscriberCount = resolved?.subscriberCount || null;

    const channel = await this.prisma.channel.upsert({
      where: { id: channelId },
      update: {
        name: channelName,
        category: data.category || 'General',
        language: data.language || 'English',
        thumbnail: thumbnail,
        description: description,
        subscriberCount: subscriberCount,
        isActive: true,
      },
      create: {
        id: channelId,
        name: channelName,
        category: data.category || 'General',
        language: data.language || 'English',
        thumbnail: thumbnail,
        description: description,
        subscriberCount: subscriberCount,
        isActive: true,
      },
    });

    // Trigger instant video sync (API with RSS fallback)
    this.syncService.syncChannel(channel.id, channel.category).catch((e) => {
      this.logger.warn(`Initial sync error for added channel ${channel.id}: ${e.message}`);
    });

    // Auto-subscribe channel to Google WebSub for instant live push events
    this.syncService.subscribeChannelToWebSub(channel.id).catch((e) => {
      this.logger.warn(`WebSub subscription error for added channel ${channel.id}: ${e.message}`);
    });

    await this.cache?.invalidate('channels', 'videos', 'video-search');

    return {
      status: 'success',
      message: 'Channel successfully added and video ingestion started',
      channel,
    };
  }

  async syncChannel(id: string) {
    const channel = await this.prisma.channel.findUnique({
      where: { id },
    });
    if (!channel) {
      throw new NotFoundException(`Channel ${id} not found`);
    }

    // Trigger full sync
    this.syncService.syncChannel(channel.id, channel.category).catch((e) => {
      this.logger.error(`Error syncing channel ${channel.name}: ${e.message}`);
    });

    return {
      status: 'accepted',
      message: `Sync process initiated for channel ${channel.name}`,
    };
  }

  async setChannelActive(id: string, isActive: boolean) {
    const channel = await this.prisma.channel.findUnique({ where: { id } });
    if (!channel) {
      throw new NotFoundException('Channel not found');
    }
    const updated = await this.prisma.channel.update({
      where: { id },
      data: { isActive },
    });
    // Invalidate search + feed caches immediately so deactivated channels never leak from Redis.
    // Vectors remain in Upstash (enforced via Neon isActive=true) so re-enabling costs 0 ops.
    await this.cache?.invalidate('channels', 'videos', 'video-search');
    return {
      status: 'success',
      isActive: updated.isActive,
      channel: updated,
    };
  }

  async toggleChannelActive(id: string) {
    const channel = await this.prisma.channel.findUnique({ where: { id } });
    if (!channel) {
      throw new NotFoundException('Channel not found');
    }
    return this.setChannelActive(id, !channel.isActive);
  }

  async removeChannel(id: string) {
    try {
      // Preserve curated / group-organized videos by detaching their channelId
      await this.prisma.video.updateMany({
        where: {
          channelId: id,
          OR: [{ groupId: { not: null } }, { curatedAt: { not: null } }],
        },
        data: { channelId: null },
      });

      // Capture only non-curated channel video IDs for deletion & vector cleanup.
      const existingVideos = await this.prisma.video.findMany({
        where: { channelId: id },
        select: { id: true },
      });
      const videoIds = existingVideos.map((v) => v.id);

      if (videoIds.length > 0) {
        await this.prisma.audioTrack.deleteMany({
          where: { youtubeVideoId: { in: videoIds } },
        });
      }
      await this.prisma.audioSeries.deleteMany({
        where: { channelId: id, groupId: null },
      });

      await this.prisma.video.deleteMany({
        where: { channelId: id },
      });

      const deleted = await this.prisma.channel.delete({
        where: { id },
      });

      await this.cache?.invalidate('channels', 'videos', 'video-search', 'audio', 'groups');

      if (videoIds.length > 0) {
        this.videoVector?.deleteIds(videoIds).catch((err: any) => {
          this.logger.warn(`Upstash cleanup failed for removed channel ${id}: ${err?.message || err}`);
        });
      }

      return {
        status: 'success',
        message: `Channel ${deleted.name} (${id}) and videos removed successfully`,
        channel: deleted,
      };
    } catch (e: any) {
      this.logger.error(`Error removing channel ${id}: ${e.message}`);
      throw e;
    }
  }

  // --- User Channel Subscriptions ---

  private clampClientTimestamp(raw?: number | string | Date | null): Date {
    const now = Date.now();
    const maxAllowed = now + 60_000;
    if (!raw) return new Date(now);
    const parsed =
      raw instanceof Date
        ? raw.getTime()
        : typeof raw === 'number'
          ? raw
          : Date.parse(String(raw));
    if (!Number.isFinite(parsed) || parsed <= 0) return new Date(now);
    return new Date(Math.min(parsed, maxAllowed));
  }

  private async ensureUser(user: { userId: string; email?: string | null }) {
    const email = (user.email || '').trim().toLowerCase();
    if (!email) {
      if (typeof (this.prisma.user as any)?.findUnique === 'function') {
        const existing = await (this.prisma.user as any).findUnique({
          where: { id: user.userId },
        });
        if (existing) {
          return existing;
        }
      }
      throw new UnauthorizedException('Valid user email is required');
    }

    try {
      await this.prisma.user.upsert({
        where: { id: user.userId },
        update: {
          email,
          role: 'USER',
          lastLoginAt: new Date(),
        },
        create: {
          id: user.userId,
          email,
          role: 'USER',
          displayName: 'User',
          isBlocked: false,
          lastLoginAt: new Date(),
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && typeof (this.prisma.user as any)?.findUnique === 'function') {
        const existing = await (this.prisma.user as any).findUnique({
          where: { id: user.userId },
        });
        if (existing) {
          return existing;
        }
      }
      throw err;
    }
  }

  async listSubscriptions(userId: string) {
    return this.listSubscriptionsUncached(userId);
  }

  private async listSubscriptionsUncached(userId: string) {
    const rows = await this.prisma.channelSubscription.findMany({
      where: { userId, isActive: true },
      include: {
        channel: {
          include: { _count: { select: { videos: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      channelIds: rows.map((r) => r.channelId),
      channels: rows.map((r) => ({
        ...r.channel,
        videoCount: r.channel._count.videos,
        isSubscribed: true,
      })),
    };
  }

  async subscribe(
    user: { userId: string; email?: string | null },
    channelId: string,
    clientUpdatedAt?: number | string | Date,
  ) {
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
    });
    if (!channel) {
      throw new NotFoundException(`Channel ${channelId} not found`);
    }

    await this.ensureUser(user);
    const ts = this.clampClientTimestamp(clientUpdatedAt);
    await this.upsertSubscriptionAtomic(user.userId, channelId, true, ts);

    return { status: 'subscribed', channelId, clientUpdatedAt: ts.getTime() };
  }

  async unsubscribe(
    userId: string,
    channelId: string,
    clientUpdatedAt?: number | string | Date,
  ) {
    const ts = this.clampClientTimestamp(clientUpdatedAt);
    await this.upsertSubscriptionAtomic(userId, channelId, false, ts);
    return { status: 'unsubscribed', channelId, clientUpdatedAt: ts.getTime() };
  }

  private async upsertSubscriptionAtomic(
    userId: string,
    channelId: string,
    isActive: boolean,
    ts: Date,
  ) {
    if (typeof (this.prisma as any).$executeRaw === 'function') {
      await (this.prisma as any).$executeRaw(
        Prisma.sql`
          INSERT INTO "ChannelSubscription" ("id", "userId", "channelId", "isActive", "clientUpdatedAt", "createdAt")
          VALUES (${randomUUID()}, ${userId}, ${channelId}, ${isActive}, ${ts}, NOW())
          ON CONFLICT ("userId", "channelId") DO UPDATE
          SET "isActive" = EXCLUDED."isActive",
              "clientUpdatedAt" = EXCLUDED."clientUpdatedAt"
          WHERE "ChannelSubscription"."clientUpdatedAt" <= EXCLUDED."clientUpdatedAt"
        `,
      );
      return;
    }

    if (isActive) {
      await this.prisma.channelSubscription.upsert({
        where: { userId_channelId: { userId, channelId } },
        update: { isActive: true, clientUpdatedAt: ts },
        create: { userId, channelId, isActive: true, clientUpdatedAt: ts },
      });
    } else {
      await this.prisma.channelSubscription.updateMany({
        where: { userId, channelId, clientUpdatedAt: { lte: ts } },
        data: { isActive: false, clientUpdatedAt: ts },
      });
    }
  }

  // --- Channel Requests Workflow ---

  private normalizeRequestTarget(raw: string): string {
    const trimmed = raw.trim().replace(/^https?:\/\/m\.youtube\.com/i, 'https://www.youtube.com');
    if (trimmed.includes('youtube.com/channel/')) {
      return trimmed.split('youtube.com/channel/')[1].split('/')[0].split('?')[0].split('#')[0];
    }
    if (trimmed.includes('youtube.com/@')) {
      return `@${trimmed.split('youtube.com/@')[1].split('/')[0].split('?')[0].split('#')[0]}`;
    }
    if (trimmed.startsWith('@')) {
      return `@${trimmed.substring(1).split('/')[0].split('?')[0].split('#')[0]}`;
    }
    if (trimmed.startsWith('UC') && trimmed.length >= 20) {
      return trimmed.split('/')[0].split('?')[0].split('#')[0];
    }
    return trimmed;
  }

  async listRequests() {
    return this.prisma.channelRequest.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPendingRequestsSummary() {
    const [channelRequests, videoRequests] = await Promise.all([
      this.prisma.channelRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.videoRequest.count({ where: { status: 'PENDING' } }),
    ]);
    return {
      channelRequests,
      videoRequests,
      total: channelRequests + videoRequests,
    };
  }

  async createRequest(data: {
    channelUrl: string;
    channelName?: string;
    notes?: string;
    submittedBy?: string;
  }) {
    const rawUrl = (data?.channelUrl || '').trim();
    if (!rawUrl) {
      throw new BadRequestException('Channel URL or ID is required');
    }

    const normalized = this.normalizeRequestTarget(rawUrl);
    let resolvedId: string | null = null;
    let resolvedName: string | null = null;
    if (!(normalized.startsWith('UC') && normalized.length >= 20)) {
      try {
        const resolved = await this.resolveChannelInfo(normalized);
        if (resolved?.id && resolved.id.startsWith('UC') && resolved.id.length >= 20) {
          resolvedId = resolved.id;
        }
        if (resolved?.name && resolved.name !== normalized && resolved.name !== rawUrl) {
          resolvedName = resolved.name;
        }
      } catch {
        // Non-fatal: fall back to normalized handle/URL
      }
    }

    const candidateUrls = Array.from(
      new Set([rawUrl, normalized, ...(resolvedId ? [resolvedId] : [])]),
    );

    // Check if channel already exists in the platform
    const existingChannel = await this.prisma.channel.findFirst({
      where: {
        id: { in: candidateUrls },
      },
      select: { id: true, name: true },
    });
    if (existingChannel) {
      throw new ConflictException(`Channel "${existingChannel.name}" is already available.`);
    }

    // Check if an identical pending request already exists
    const existingPending = await this.prisma.channelRequest.findFirst({
      where: {
        status: 'PENDING',
        OR: candidateUrls.map((u) => ({
          channelUrl: { equals: u, mode: 'insensitive' as const },
        })),
      },
      select: { id: true },
    });
    if (existingPending) {
      throw new ConflictException('A pending request for this channel already exists.');
    }

    const cleanName = (data.channelName || '').trim() || resolvedName || null;
    const cleanNotes = (data.notes || '').trim() || null;

    const created = await this.prisma.channelRequest.create({
      data: {
        channelUrl: resolvedId || normalized,
        channelName: cleanName,
        notes: cleanNotes,
        submittedBy: (data.submittedBy || '').trim() || 'Anonymous',
        status: 'PENDING',
      },
    });

    if (this.push) {
      void this.push
        .notifyAdminRequest({
          kind: 'channel',
          requestId: created.id,
          title: created.channelName || created.channelUrl,
          submittedBy: created.submittedBy,
        })
        .catch((err: any) =>
          this.logger.warn(`Admin channel request push failed: ${err?.message || err}`),
        );
    }

    return created;
  }

  async approveRequest(id: string, adminEmail?: string) {
    const req = await this.prisma.channelRequest.findUnique({
      where: { id },
    });

    if (!req) {
      throw new NotFoundException(`Channel request ${id} not found`);
    }
    if (req.status !== 'PENDING') {
      throw new ConflictException(`Channel request is already ${req.status.toLowerCase()}`);
    }

    // Add the channel to database and ingest videos — never pass free-text notes as channel name
    const addResult = await this.addChannel({
      channelUrl: req.channelUrl,
      name: req.channelName || undefined,
      adminEmail,
    });

    // Mark request as APPROVED
    const updatedReq = await this.prisma.channelRequest.update({
      where: { id },
      data: { status: 'APPROVED' },
    });

    return {
      status: 'success',
      message: 'Channel request approved and channel successfully added',
      request: updatedReq,
      channel: addResult.channel,
    };
  }

  async rejectRequest(id: string, reason?: string) {
    const req = await this.prisma.channelRequest.findUnique({
      where: { id },
    });

    if (!req) {
      throw new NotFoundException(`Channel request ${id} not found`);
    }
    if (req.status !== 'PENDING') {
      throw new ConflictException(`Channel request is already ${req.status.toLowerCase()}`);
    }

    const updatedReq = await this.prisma.channelRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        notes: reason ? `${req.notes || ''} [Rejected: ${reason}]`.trim() : req.notes,
      },
    });

    return {
      status: 'success',
      message: 'Channel request rejected',
      request: updatedReq,
    };
  }
}

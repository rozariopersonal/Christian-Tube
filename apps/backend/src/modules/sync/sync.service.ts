import { youtubeCaptionAvailability } from '../youtube/video-caption-status';
import { isIncrementalChannelSync } from './channel-sync-mode';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { YoutubeService, ExtractedVideo, YOUTUBE_CHANNEL_ID_RE } from '../youtube/youtube.service';
import { CacheService } from '../cache/cache.service';
import { VideoVectorService } from '../video-vector/video-vector.service';
import { extractVideoMetadata, isSongChannel } from './metadata-extractor';
import { VideoPushService } from '../notifications/video-push.service';
import { Prisma } from '@prisma/client';
import { WebSubEntry, parseRelayedWebSubEntries } from './websub-relay';
import { changedSyncFields, SyncInvalidationBatch, SYNC_VIDEO_SELECT } from './sync-change-tracking';

type SyncVideoSnapshot = Prisma.VideoGetPayload<{ select: typeof SYNC_VIDEO_SELECT }>;

function isActiveOrUpcomingBroadcast(video: any): boolean {
  const broadcastState = video?.snippet?.liveBroadcastContent;
  return broadcastState === 'live' || broadcastState === 'upcoming';
}

@Injectable()
export class SyncService implements OnModuleInit {
  private readonly logger = new Logger(SyncService.name);
  private isSyncing = false;
  private syncEnabledOverride: boolean | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly youtubeService: YoutubeService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly videoVector?: VideoVectorService,
    @Optional() private readonly videoPushService?: VideoPushService,
  ) {}

  private notifyIfNewVideo(
    isNew: boolean,
    saved: any,
    options: { fullSync?: boolean } = {},
  ) {
    if (!isNew || !this.videoPushService || !saved?.id) return;
    this.videoPushService
      .notifyNewVideoIfEligible(this.toVideoPushPayload(saved), options)
      .catch((e: any) => {
        this.logger.warn(`Video push notify warning for ${saved.id}: ${e?.message || e}`);
      });
  }

  private toVideoPushPayload(saved: any) {
    return {
      id: saved.id,
      title: saved.title,
      channelId: saved.channelId,
      channelName: saved.channelName,
      channelThumbnail: saved.channelThumbnail,
      thumbnail: saved.thumbnail,
      duration: saved.duration,
      publishedAt: saved.publishedAt,
      type: saved.type,
      mediaKind: saved.mediaKind,
    };
  }

  private parseCtMeta(description?: string | null): any {
    if (!description) return null;
    const jsonMatch = description.match(/<!--\s*CT_META:\s*(\{.*?\})\s*-->/s);
    if (!jsonMatch) return null;
    try {
      return JSON.parse(jsonMatch[1]);
    } catch (_) {
      return null;
    }
  }

  private async resolveCustomShortSource(
    parsedMeta: any,
    defaults: {
      channelId: string;
      channelName: string;
      channelThumbnail: string | null;
      channelSubscriberCount?: string | null;
      category: string;
    },
    existing?: {
      channelId?: string | null;
      channelName?: string | null;
      channelThumbnail?: string | null;
      category?: string | null;
      metadata?: any;
    } | null,
    hostedChannelId?: string | null,
  ): Promise<{
    channelId: string;
    channelName: string;
    channelThumbnail: string | null;
    channelSubscriberCount: string | null;
    category: string;
    language?: string;
  }> {
    let channelId = defaults.channelId;
    let channelName = defaults.channelName;
    let channelThumbnail = defaults.channelThumbnail ?? null;
    let channelSubscriberCount = defaults.channelSubscriberCount ?? null;
    let category = defaults.category;
    let language: string | undefined =
      typeof parsedMeta?.language === 'string' && parsedMeta.language.trim()
        ? parsedMeta.language.trim()
        : undefined;
    let resolved = false;

    if (parsedMeta?.sourceChannelId) {
      const sourceChannel = await this.prisma.channel
        .findUnique({ where: { id: parsedMeta.sourceChannelId } })
        .catch(() => null);
      if (sourceChannel) {
        channelId = sourceChannel.id;
        channelName = sourceChannel.name || parsedMeta.sourceChannelName || channelName;
        channelThumbnail =
          sourceChannel.thumbnail ?? parsedMeta.sourceChannelThumbnail ?? channelThumbnail;
        channelSubscriberCount = sourceChannel.subscriberCount ?? channelSubscriberCount;
        category = sourceChannel.category || parsedMeta.category || category;
        if (sourceChannel.language) {
          language = sourceChannel.language;
        }
        resolved = true;
      }
    }

    if (
      parsedMeta?.sourceVideoId &&
      (!resolved || !language || !category || category === 'General' || category === 'Shorts')
    ) {
      const sourceVideo = await this.prisma.video
        .findUnique({
          where: { id: parsedMeta.sourceVideoId },
          include: { channel: true },
        })
        .catch(() => null);
      if (sourceVideo) {
        if (!resolved) {
          if (sourceVideo.channelId) {
            channelId = sourceVideo.channelId;
            resolved = true;
          } else if (sourceVideo.channel?.id) {
            channelId = sourceVideo.channel.id;
            resolved = true;
          }
          channelName =
            sourceVideo.channelName ||
            sourceVideo.channel?.name ||
            parsedMeta.sourceChannelName ||
            channelName;
          channelThumbnail =
            sourceVideo.channelThumbnail ??
            sourceVideo.channel?.thumbnail ??
            parsedMeta.sourceChannelThumbnail ??
            channelThumbnail;
          channelSubscriberCount =
            sourceVideo.channelSubscriberCount ??
            sourceVideo.channel?.subscriberCount ??
            channelSubscriberCount;
        }
        if (!category || category === 'General' || category === 'Shorts') {
          category =
            sourceVideo.category ||
            sourceVideo.channel?.category ||
            parsedMeta.category ||
            category;
        }
        if (!language) {
          language =
            sourceVideo.channel?.language ||
            (sourceVideo.metadata as any)?.language ||
            undefined;
        }
      }
    }

    if (!resolved && existing?.channelId && existing.channelId !== hostedChannelId) {
      channelId = existing.channelId;
      channelName = existing.channelName || parsedMeta?.sourceChannelName || channelName;
      channelThumbnail =
        existing.channelThumbnail ?? parsedMeta?.sourceChannelThumbnail ?? channelThumbnail;
      category = existing.category || parsedMeta?.category || category;
    }

    return {
      channelId,
      channelName,
      channelThumbnail,
      channelSubscriberCount,
      category,
      language,
    };
  }

  private queueVectorUpsert(videos: any[]) {
    if (!this.videoVector || !videos.length) return;
    this.videoVector.upsertVideos(videos).catch((e: any) => {
      this.logger.warn(`Upstash video vector upsert warning: ${e?.message || e}`);
    });
  }

  private createInvalidationBatch(): SyncInvalidationBatch {
    return new SyncInvalidationBatch(async (...namespaces) => {
      await this.cache?.invalidate(...namespaces);
    });
  }

  private async saveSyncedVideo(
    existing: SyncVideoSnapshot | null | undefined,
    args: Prisma.VideoUpsertArgs,
    batch: SyncInvalidationBatch,
  ): Promise<SyncVideoSnapshot> {
    if (existing) {
      const changes = changedSyncFields(existing, args.update as Record<string, unknown>);
      if (!Object.keys(changes).length) return existing;
      args = { ...args, update: changes as Prisma.VideoUpdateInput };
    }
    const saved = await this.prisma.video.upsert(args);
    await batch.record(!existing);
    return saved;
  }

  private async loadSyncVideos(ids: string[]): Promise<Map<string, SyncVideoSnapshot>> {
    if (!ids.length) return new Map();
    const videos = await this.prisma.video.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: SYNC_VIDEO_SELECT,
    });
    return new Map(videos.map((video) => [video.id, video]));
  }

  isSyncEnabled(): boolean {
    if (this.syncEnabledOverride !== null) return this.syncEnabledOverride;
    const cfg = this.configService.get<boolean>('youtubeSyncEnabled');
    if (cfg !== undefined) return cfg;
    return process.env.YOUTUBE_SYNC_ENABLED !== 'false';
  }

  setSyncEnabled(enabled: boolean): void {
    this.syncEnabledOverride = enabled;
    this.logger.log(`YouTube sync runtime override set to: ${enabled}`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async removeConfirmedPrivateVideo(videoId: string): Promise<boolean> {
    let removed = false;
    try {
      const deletedTracks = await this.prisma.audioTrack.findMany({
        where: { youtubeVideoId: videoId },
        select: { id: true, seriesId: true },
      });
      if (deletedTracks.length > 0) {
        await this.prisma.audioTrack.deleteMany({
          where: { youtubeVideoId: videoId },
        });
        for (const sid of new Set(deletedTracks.map((t) => t.seriesId))) {
          const count = await this.prisma.audioTrack.count({ where: { seriesId: sid } });
          if (count === 0 && sid.startsWith('grp-')) {
            await this.prisma.audioSeries.deleteMany({ where: { id: sid } });
          } else {
            const latest = await this.prisma.audioTrack.findFirst({
              where: { seriesId: sid },
              orderBy: { publishedAt: 'desc' },
              select: { publishedAt: true },
            });
            await this.prisma.audioSeries.updateMany({
              where: { id: sid },
              data: { trackCount: count, latestPublishedAt: latest?.publishedAt ?? null },
            });
          }
        }
        await this.cache?.invalidate('audio-catalog');
      }
      const deletedVideos = await this.prisma.video.deleteMany({
        where: { id: videoId },
      });
      if (deletedVideos.count > 0) {
        removed = true;
      }
      const shortCreationModel = (this.prisma as any).shortCreation;
      if (shortCreationModel?.deleteMany) {
        const deletedCreations = await shortCreationModel.deleteMany({
          where: { youtubeVideoId: videoId },
        });
        if (deletedCreations?.count > 0) {
          removed = true;
        }
      }
      if (removed) {
        this.logger.log(`Removed confirmed private video record: ${videoId}`);
        await this.cache?.invalidate('videos', 'channels', 'video-search', 'audio', 'groups');
      }
    } catch (err: any) {
      this.logger.warn(`Failed to remove confirmed private video ${videoId}: ${err.message}`);
    }
    return removed;
  }

  async onModuleInit() {
    if (process.env.CLOUD_RUN_SCHEDULED_TASKS === 'true') return;
    if (!this.isSyncEnabled()) {
      this.logger.log('YouTube sync is disabled (YOUTUBE_SYNC_ENABLED=false). Skipping boot WebSub & channel sync.');
      return;
    }

    const syncOnBoot = process.env.SYNC_ON_BOOT === 'true' || this.configService.get<string>('SYNC_ON_BOOT') === 'true';
    setTimeout(async () => {
      // 1. Auto-subscribe all active channels to Google WebSub Hub
      this.renewAllWebSubSubscriptions().catch((e) => {
        this.logger.warn(`Initial WebSub subscription error on boot: ${e.message}`);
      });

      if (syncOnBoot) {
        // 2. Launch centralized sync on wakeup / boot only if SYNC_ON_BOOT=true
        this.syncAllChannels().catch((e) => {
          this.logger.warn(`Initial automated sync on boot error: ${e.message}`);
        });

        // 3. Backfill missing metadata & durations
        this.backfillVideoMetadata(500).catch((e) => {
          this.logger.warn(`Initial automated backfill on boot error: ${e.message}`);
        });
      } else {
        this.logger.log('Boot-time channel sync disabled (SYNC_ON_BOOT != true). Daily sync will run at 12:00 PM (IST).');
      }
    }, 3000);
  }

  /**
   * Periodic scheduler: Runs once a day at 12:00 PM (Noon) local time (IST)
   */
  @Cron('0 0 12 * * *', {
    timeZone: process.env.TIMEZONE || 'Asia/Kolkata',
  })
  async scheduledSync() {
    if (!this.isSyncEnabled()) {
      this.logger.log('Daily scheduled YouTube sync skipped (YOUTUBE_SYNC_ENABLED=false).');
      return { status: 'disabled' };
    }
    this.logger.log('⏰ Triggering daily daytime scheduled channel sync sweep at 12:00 PM (IST)...');
    return this.syncAllChannels();
  }

  /**
   * Renew Google WebSub leases every 3 days (leases expire after ~5 days).
   */
  @Cron('0 30 11 */3 * *', {
    timeZone: process.env.TIMEZONE || 'Asia/Kolkata',
  })
  async scheduledWebSubRenewal() {
    if (!this.isSyncEnabled()) return;
    this.logger.log('Renewing Google WebSub channel subscriptions (3-day schedule)...');
    await this.renewAllWebSubSubscriptions();
  }

  /**
   * Centralized sync method: Ingests videos for all active channels
   */
  async syncAllChannels(force = false, full = false) {
    if (!force && !this.isSyncEnabled()) {
      this.logger.log('YouTube sync is disabled (YOUTUBE_SYNC_ENABLED=false). Skipping syncAllChannels.');
      return { status: 'disabled', message: 'YouTube sync is disabled in this environment.' };
    }
    if (this.isSyncing) {
      this.logger.log('Previous channel sync cycle is still active. Skipping concurrent run.');
      return { status: 'skipped', message: 'Sync already in progress' };
    }
    this.isSyncing = true;
    const batch = this.createInvalidationBatch();

    try {
      // Ensure instance custom YouTube channel is registered if configured
      const customChannelId = this.configService.get<string>('shorts.customChannelId');
      if (customChannelId && customChannelId.startsWith('UC')) {
        try {
          const current = await this.prisma.channel.findUnique({
            where: { id: customChannelId }, select: { isActive: true },
          });
          if (!current?.isActive) {
            await this.prisma.channel.upsert({
              where: { id: customChannelId },
              update: { isActive: true },
              create: {
                id: customChannelId,
                name: 'Community Shorts',
                isActive: true,
                category: 'Shorts',
              },
            });
            await batch.record(true);
            await batch.flushNew();
          }
        } catch (_) {}
      }

      const channels = await this.prisma.channel.findMany({
        where: { isActive: true },
        orderBy: { updatedAt: 'asc' },
      });

      if (!channels.length) {
        this.logger.log('No active channels found to sync.');
        return { status: 'completed', count: 0 };
      }

      this.logger.log(`🔄 Centralized sync started for ${channels.length} active channels (full=${full})...`);

      let succeeded = 0;
      let failed = 0;
      for (const channel of channels) {
        try {
          await this.syncChannel(channel.id, channel.category, force, { full }, batch);
          succeeded++;
        } catch (err: any) {
          failed++;
          this.logger.error(`Error syncing channel ${channel.name} (${channel.id}): ${err.message}`);
        }
        await this.sleep(250);
      }

      return { status: 'success', channelCount: channels.length, succeeded, failed };
    } finally {
      try {
        await batch.flush();
      } finally {
        this.isSyncing = false;
      }
    }
  }

  /**
   * Sync a single channel using YouTube API or Web Scraper fallback
   */
  async syncChannel(
    channelId: string,
    defaultCategory?: string | null,
    force = false,
    options: { full?: boolean } = {},
    sharedBatch?: SyncInvalidationBatch,
  ) {
    if (this.configService.get<string>('productionGeneration') === 'v2' && !YOUTUBE_CHANNEL_ID_RE.test(channelId)) {
      throw new Error('Cannot sync an invalid YouTube channel ID');
    }
    if (!force && !this.isSyncEnabled()) {
      this.logger.log(`YouTube sync disabled; skipping syncChannel(${channelId}).`);
      return;
    }
    const batch = sharedBatch || this.createInvalidationBatch();
    try {
      // 1. Refresh channel metadata
      if (await this.refreshChannelMetadata(channelId)) await batch.record();

      // 2. Try official YouTube Data API v3 playlist sync
      if (this.youtubeService.hasApiKey()) {
        try {
          await this.syncViaPlaylistApi(channelId, defaultCategory, options, batch);
          return;
        } catch (err: any) {
          this.logger.warn(
            `YouTube API playlist sync failed for ${channelId}: ${err.message}. Falling back to web scraper...`,
          );
        }
      }

      // 3. Fallback: Web Scraper & Atom RSS sync
      await this.syncViaWebScraper(channelId, defaultCategory, options, batch);
    } finally {
      if (sharedBatch) {
        await batch.flushNew();
        await batch.flushIfDue();
      }
      else await batch.flush();
    }
  }

  /**
   * Syncs videos using the YouTube Data API v3 Uploads playlist (UU...)
   */
  private async syncViaPlaylistApi(
    channelId: string,
    defaultCategory: string | null | undefined,
    options: { full?: boolean },
    batch: SyncInvalidationBatch,
  ) {
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
    });
    if (!channel) return;

    const uploadsPlaylistId = channelId.startsWith('UC')
      ? `UU${channelId.substring(2)}`
      : channelId;

    const isIncremental = isIncrementalChannelSync(channel.syncStatus, channel.syncCursor, options.full,
      this.configService.get<string>('productionGeneration') === 'v2');
    let pageToken: string | undefined = (channel as any).syncCursor || undefined;
    let batchesProcessed = 0;
    let totalSyncedInRun = 0;
    const syncedForVector: any[] = [];
    const maxBatches = 500; // Ingests up to 25,000 videos continuously

    while (batchesProcessed < maxBatches) {
      batchesProcessed++;

      const playlistRes = await this.youtubeService.fetchPlaylistItems(uploadsPlaylistId, pageToken);
      const items = playlistRes.items || [];
      const nextPageToken = playlistRes.nextPageToken;

      if (!items.length) {
        await this.prisma.channel.update({
          where: { id: channelId },
          data: {
            syncStatus: 'COMPLETED',
            syncCursor: null,
            lastSyncedAt: new Date(),
          } as any,
        });
        break;
      }

      const videoIds = items
        .map((it: any) => it.contentDetails?.videoId || it.snippet?.resourceId?.videoId)
        .filter(Boolean);

      const existingVideos = await this.loadSyncVideos(videoIds);
      const existingIds = new Set(
        [...existingVideos.values()].filter((video) => video.channelId === channelId).map((video) => video.id),
      );

      const visibilityMap = await this.youtubeService.verifyVideosVisibility(videoIds, {
        allowShortsOAuth: true,
        expectedChannelId: channelId,
      });

      for (const it of items) {
        const videoId = it.contentDetails?.videoId || it.snippet?.resourceId?.videoId;
        if (!videoId) continue;

        try {
          const visibility = visibilityMap.get(videoId);
          if (!visibility) continue;

          if (visibility.status === 'private') {
            await this.removeConfirmedPrivateVideo(videoId);
            continue;
          }

          if (visibility.status !== 'eligible' || !visibility.item) {
            continue;
          }

          const detail = visibility.item;
          // Do not sync upcoming or active broadcasts as ordinary videos. They
          // can be reconsidered after YouTube marks them as regular VODs.
          if (isActiveOrUpcomingBroadcast(detail)) continue;

          const snippet = detail.snippet;
          if (!snippet) continue;
          const contentDetails = detail.contentDetails;
          const stats = detail.statistics;

          const duration = this.youtubeService.parseIsoDuration(contentDetails?.duration || '');
          const durationSeconds = this.youtubeService.parseIsoDurationSeconds(contentDetails?.duration || '');
          const title = snippet?.title || 'Video';
          const titleLower = title.toLowerCase();
          const description = snippet?.description || '';
          const descLower = description.toLowerCase();
          const hasShortsTag = titleLower.includes('#short') || descLower.includes('#short');
          const isSong = isSongChannel(channel.name, channel.category);
          const isShort = isSong ? hasShortsTag : ((durationSeconds > 0 && durationSeconds <= 180) || hasShortsTag);
          const videoType = isShort ? 'SHORT' : 'VIDEO';
          const videoCategory = isSong ? 'Songs' : (defaultCategory || channel.category || 'General');
          const viewCount = stats?.viewCount ? parseInt(stats.viewCount, 10) : 0;
          const thumb =
            snippet?.thumbnails?.maxres?.url ||
            snippet?.thumbnails?.high?.url ||
            snippet?.thumbnails?.medium?.url ||
            snippet?.thumbnails?.default?.url ||
            `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
          const tags = snippet?.tags || [];
          const publishedAt = snippet?.publishedAt ? new Date(snippet.publishedAt) : new Date();

          const parsedMeta = isShort ? this.parseCtMeta(description) : null;
          const customChannelId = this.configService.get<string>('shorts.customChannelId');
          const isCustomChannelSweep = !customChannelId || channelId === customChannelId;
          const isCustomShort =
            isShort &&
            isCustomChannelSweep &&
            Boolean(parsedMeta?.sourceChannelId || parsedMeta?.sourceVideoId);

          const existingCurated = existingVideos.get(videoId) ?? null;
          const preserveCurated =
            existingCurated != null &&
            (existingCurated.curatedAt != null ||
              existingCurated.groupId != null ||
              existingCurated.mediaKind !== 'VIDEO');

          let resolvedChannelId = channelId;
          let resolvedChannelName = snippet?.channelTitle || channel.name;
          let resolvedChannelThumbnail: string | null = channel.thumbnail ?? null;
          let resolvedChannelSubscriberCount: string | null = channel.subscriberCount ?? null;
          let resolvedCategory = videoCategory;
          let resolvedLanguage: string | undefined;

          if (isCustomShort) {
            const sourceInfo = await this.resolveCustomShortSource(
              parsedMeta,
              {
                channelId,
                channelName: resolvedChannelName,
                channelThumbnail: channel.thumbnail ?? null,
                channelSubscriberCount: channel.subscriberCount ?? null,
                category: videoCategory,
              },
              existingCurated,
              customChannelId || channelId,
            );
            resolvedChannelId = sourceInfo.channelId;
            resolvedChannelName = sourceInfo.channelName;
            resolvedChannelThumbnail = sourceInfo.channelThumbnail;
            resolvedChannelSubscriberCount = sourceInfo.channelSubscriberCount;
            resolvedCategory = sourceInfo.category;
            resolvedLanguage = sourceInfo.language;
          }

          const extractedMetadata = extractVideoMetadata({
            title,
            description,
            channelTitle: resolvedChannelName,
            tags,
          });
          const videoMetadata: Record<string, any> = isCustomShort
            ? {
                ...(extractedMetadata as Record<string, any>),
                isCustomShort: true,
                hostedChannelId: customChannelId || channelId,
                ...(resolvedLanguage || (existingCurated?.metadata as any)?.language
                  ? { language: resolvedLanguage || (existingCurated?.metadata as any)?.language }
                  : {}),
              }
            : (extractedMetadata as Record<string, any>);

          const isNewVideo = existingCurated == null;
          const saved = await this.saveSyncedVideo(existingCurated, {
            where: { id: videoId },
            update: {
              type: preserveCurated ? undefined : videoType,
              title,
              description,
              thumbnail: thumb,
              channelId: resolvedChannelId,
              publishedAt: snippet.publishedAt ? publishedAt : undefined,
              channelName: resolvedChannelName,
              channelThumbnail: resolvedChannelThumbnail,
              channelSubscriberCount: resolvedChannelSubscriberCount,
              duration,
              hasCaptions: youtubeCaptionAvailability({ contentDetails }),
              viewCount,
              tags,
              category: preserveCurated ? undefined : resolvedCategory,
              metadata: videoMetadata as any,
              creatorUserId: parsedMeta?.creatorUserId || undefined,
              creatorName: parsedMeta?.creatorName || undefined,
              creatorEmail: parsedMeta?.creatorEmail || undefined,
              sourceVideoId: parsedMeta?.sourceVideoId || undefined,
              clipStartTime: parsedMeta?.startTime != null ? Number(parsedMeta.startTime) : undefined,
              clipEndTime: parsedMeta?.endTime != null ? Number(parsedMeta.endTime) : undefined,
              cropOffsetX: parsedMeta?.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : undefined,
            },
            create: {
              id: videoId,
              type: videoType,
              title,
              description,
              thumbnail: thumb,
              channelId: resolvedChannelId,
              channelName: resolvedChannelName,
              channelThumbnail: resolvedChannelThumbnail,
              channelSubscriberCount: resolvedChannelSubscriberCount,
              publishedAt,
              duration,
              hasCaptions: youtubeCaptionAvailability({ contentDetails }),
              viewCount,
              tags,
              category: resolvedCategory,
              metadata: videoMetadata as any,
              creatorUserId: parsedMeta?.creatorUserId || null,
              creatorName: parsedMeta?.creatorName || null,
              creatorEmail: parsedMeta?.creatorEmail || null,
              sourceVideoId: parsedMeta?.sourceVideoId || null,
              clipStartTime: parsedMeta?.startTime != null ? Number(parsedMeta.startTime) : null,
              clipEndTime: parsedMeta?.endTime != null ? Number(parsedMeta.endTime) : null,
              cropOffsetX: parsedMeta?.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : 0.0,
              clippedAt: parsedMeta ? new Date() : null,
            },
          }, batch);
          existingVideos.set(videoId, saved);
          this.notifyIfNewVideo(isNewVideo, saved, { fullSync: options.full });
          syncedForVector.push(saved);
          totalSyncedInRun++;
        } catch (videoErr: any) {
          this.logger.warn(`Skipping video ${videoId} in ${channelId}: ${videoErr.message}`);
        }
      }

      await batch.flushNew();
      // During incremental sync, stop once an entire batch already exists in DB
      if (isIncremental && videoIds.length > 0 && videoIds.every((id) => existingIds.has(id))) {
        await this.prisma.channel.update({
          where: { id: channelId },
          data: { lastSyncedAt: new Date(), syncStatus: 'COMPLETED', syncCursor: null },
        });
        break;
      }

      if (nextPageToken) {
        pageToken = nextPageToken;
        await this.prisma.channel.update({
          where: { id: channelId },
          data: {
            syncCursor: nextPageToken,
            syncStatus: 'SYNCING',
            lastSyncedAt: new Date(),
          } as any,
        });
        await this.sleep(150);
      } else {
        await this.prisma.channel.update({
          where: { id: channelId },
          data: {
            syncCursor: null,
            syncStatus: 'COMPLETED',
            lastSyncedAt: new Date(),
          } as any,
        });
        break;
      }
    }

    this.queueVectorUpsert(syncedForVector);
    this.logger.log(
      `✅ Synced ${totalSyncedInRun} videos in ${batchesProcessed} batch(es) for ${channel.name} (${channelId})`,
    );
  }

  /**
   * Syncs videos via public YouTube HTML pagination + Atom RSS feed fallback.
   * Streams each fetched page directly to PostgreSQL so partial progress is preserved on failures.
   */
  private async syncViaWebScraper(
    channelId: string,
    defaultCategory: string | null | undefined,
    options: { full?: boolean; maxBatches?: number },
    batch: SyncInvalidationBatch,
  ) {
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
    });
    if (!channel) return;

    const isIncremental = isIncrementalChannelSync(channel.syncStatus, channel.syncCursor, options.full,
      this.configService.get<string>('productionGeneration') === 'v2');
    const maxBatches = options.maxBatches ?? 500;
    const syncedForVector: any[] = [];
    let syncedCount = 0;

    // 1. Initial RSS feed sync (latest 15 videos)
    const rssVideos = await this.youtubeService.scrapeRssFeed(channelId);
    const existingRss = await this.loadSyncVideos(rssVideos.map((video) => video.videoId).filter(Boolean));
    for (const v of rssVideos) {
      try {
        const saved = await this.upsertScrapedVideo(
          v, channel, defaultCategory, options.full, batch, existingRss.get(v.videoId) ?? null,
        );
        if (saved) {
          existingRss.set(v.videoId, saved);
          syncedForVector.push(saved);
          syncedCount++;
        }
      } catch (err: any) {
        this.logger.warn(`RSS upsert failed for ${v.videoId}: ${err.message}`);
      }
    }
    await batch.flushNew();

    const createPageHandler = (overrideType?: 'VIDEO' | 'SHORT') => {
      return async (pageVideos: ExtractedVideo[]): Promise<boolean> => {
        if (!pageVideos.length) return true;

        const pageIds = pageVideos.map((v) => v.videoId).filter(Boolean);
        const existingVideos = await this.loadSyncVideos(pageIds);
        const existingIds = new Set(
          [...existingVideos.values()].filter((video) => video.channelId === channelId).map((video) => video.id),
        );

        for (const v of pageVideos) {
          try {
            const payload = overrideType ? { ...v, videoType: overrideType } : v;
            const saved = await this.upsertScrapedVideo(
              payload, channel, defaultCategory, options.full, batch, existingVideos.get(v.videoId) ?? null,
            );
            if (saved) {
              existingVideos.set(v.videoId, saved);
              syncedForVector.push(saved);
              syncedCount++;
            }
          } catch (err: any) {
            this.logger.warn(`Scraped video upsert failed for ${v.videoId}: ${err.message}`);
          }
        }
        await batch.flushNew();

        if (isIncremental && pageIds.length > 0 && pageIds.every((id) => existingIds.has(id))) {
          return false;
        }
        return true;
      };
    };

    // 2. Multi-batch HTML channel /videos tab scraping (persisted page-by-page)
    const videosRes = await this.youtubeService.scrapeChannelVideosTab(channelId, {
      maxBatches,
      onPage: createPageHandler(),
    });

    // Do not scrape the /streams tab here: without YouTube API metadata it
    // mixes upcoming/live events with completed broadcasts. Completed archives
    // can enter through the /videos tab once YouTube publishes them as VODs.

    // 4. Multi-batch HTML channel /shorts tab scraping
    const isSong = isSongChannel(channel.name, channel.category);
    const shortsRes = await this.youtubeService.scrapeChannelShortsTab(channelId, {
      maxBatches,
      onPage: createPageHandler(isSong ? 'VIDEO' : 'SHORT'),
    });

    const allTabsComplete =
      (videosRes.exhausted || videosRes.stoppedEarly) &&
      (shortsRes.exhausted || shortsRes.stoppedEarly);

    this.queueVectorUpsert(syncedForVector);

    await this.prisma.channel.update({
      where: { id: channelId },
      data: {
        lastSyncedAt: new Date(),
        syncStatus: allTabsComplete ? 'COMPLETED' : 'PARTIAL',
        ...(allTabsComplete ? { syncCursor: null } : {}),
      },
    });

    this.logger.log(
      `✅ Synced total ${syncedCount} videos and shorts via web scraper for ${channel.name} (${channelId}) [status=${allTabsComplete ? 'COMPLETED' : 'PARTIAL'}]`,
    );
  }

  /**
   * Helper to upsert a scraped video into PostgreSQL
   */
  private async upsertScrapedVideo(
    v: ExtractedVideo,
    channel: any,
    defaultCategory: string | null | undefined,
    fullSync: boolean | undefined,
    batch: SyncInvalidationBatch,
    existingCurated: SyncVideoSnapshot | null,
  ) {
    const normalizedTitle = (v.title || '').trim().toLowerCase();
    if (normalizedTitle === 'private video' || normalizedTitle === '[private video]') {
      return;
    }

    // HTML/RSS fallback sources do not reliably expose broadcast state. Treat
    // entries without a resolved duration as unknown and retry them on a later
    // sync instead of storing live/scheduled broadcasts as 0:00 videos.
    if (!v.durationSeconds || v.durationSeconds <= 0) {
      this.logger.debug(
        `Skipping video ${v.videoId}: duration/broadcast state is unresolved`,
      );
      return;
    }

    const isSong = isSongChannel(channel.name, channel.category);
    const hasShortsTag = v.title.toLowerCase().includes('#short');
    const finalType = isSong ? (hasShortsTag ? 'SHORT' : 'VIDEO') : v.videoType;
    const finalCategory = isSong ? 'Songs' : (defaultCategory || channel.category || 'General');

    const videoMetadata = extractVideoMetadata({
      title: v.title,
      description: '',
      channelTitle: channel.name,
    });

    const preserveCurated =
      existingCurated != null &&
      (existingCurated.curatedAt != null ||
        existingCurated.groupId != null ||
        existingCurated.mediaKind !== 'VIDEO');

    const isNewVideo = existingCurated == null && Boolean(v.publishedAt);
    const saved = await this.saveSyncedVideo(existingCurated, {
      where: { id: v.videoId },
      update: {
        type: preserveCurated ? undefined : finalType,
        title: v.title,
        thumbnail: v.thumbnail,
        channelId: channel.id,
        duration: v.duration && v.duration !== '0:00' ? v.duration : undefined,
        viewCount: v.viewCount && v.viewCount > 0 ? v.viewCount : undefined,
        channelName: channel.name,
        channelThumbnail: channel.thumbnail,
        channelSubscriberCount: channel.subscriberCount,
        category: preserveCurated ? undefined : finalCategory,
        metadata: videoMetadata as any,
      },
      create: {
        id: v.videoId,
        type: finalType,
        title: v.title,
        description: '',
        thumbnail: v.thumbnail,
        channelId: channel.id,
        channelName: channel.name,
        channelThumbnail: channel.thumbnail,
        channelSubscriberCount: channel.subscriberCount,
        publishedAt: v.publishedAt || new Date(),
        duration: v.duration || '0:00',
        viewCount: v.viewCount || 0,
        category: finalCategory,
        metadata: videoMetadata as any,
      },
    }, batch);
    this.notifyIfNewVideo(isNewVideo, saved, { fullSync });
    return saved;
  }

  /**
   * Refresh channel metadata: avatar, title, description, subscriber count
   */
  async refreshChannelMetadata(channelId: string) {
    const meta = await this.youtubeService.fetchChannelMetadata(channelId);
    if (!meta) return false;
    const current = await this.prisma.channel.findUnique({
      where: { id: channelId },
      select: { name: true, thumbnail: true, description: true, subscriberCount: true },
    });
    const desired = {
      name: meta.title || undefined,
      thumbnail: meta.thumbnail || undefined,
      description: meta.description || undefined,
      subscriberCount: meta.subscriberCount || undefined,
    };
    const changes = current ? changedSyncFields(current, desired) : desired;
    if (!Object.keys(changes).length) return false;
    await this.prisma.channel.update({ where: { id: channelId }, data: changes as Prisma.ChannelUpdateInput });
    if ('name' in changes || 'thumbnail' in changes) await this.cache?.invalidate('audio-catalog');
    return true;
  }

  /**
   * Subscribe a channel to Google WebSub Hub
   */
  async subscribeChannelToWebSub(channelId: string, mode: 'subscribe' | 'unsubscribe' = 'subscribe') {
    return this.youtubeService.subscribeChannelToWebSub(channelId, mode);
  }

  /**
   * Auto-renew WebSub leases for all active channels daily
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async renewAllWebSubSubscriptions() {
    if (!this.isSyncEnabled()) {
      return;
    }
    const channels = await this.prisma.channel.findMany({
      where: { isActive: true },
    });
    this.logger.log(`🔄 Renewing Google WebSub subscriptions for ${channels.length} channels...`);
    for (const ch of channels) {
      await this.subscribeChannelToWebSub(ch.id, 'subscribe');
      await this.sleep(200);
    }
  }

  /**
   * Handle incoming XML push notification from Google WebSub
   */
  async handleWebSubPushNotification(xmlBody: string) {
    if (!this.isSyncEnabled()) {
      this.logger.log('WebSub push ignored (YOUTUBE_SYNC_ENABLED=false).');
      return;
    }
    if (!xmlBody || typeof xmlBody !== 'string') return;

    try {
      const videoId = xmlBody.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1].trim();
      const channelId = xmlBody.match(/<yt:channelId>([^<]+)<\/yt:channelId>/)?.[1].trim();
      const title = xmlBody.match(/<title>([^<]+)<\/title>/)?.[1].trim() || 'Video';
      const published = xmlBody.match(/<published>([^<]+)<\/published>/)?.[1].trim();
      if (!videoId || !channelId) return;
      await this.processWebSubEntry({ videoId, channelId, title, publishedAt: published ? new Date(published) : new Date() }, false);
    } catch (err: any) {
      this.logger.error(`Error handling WebSub push notification payload: ${err.message}`);
    }
  }

  async processQueuedWebSubEntry(entry: WebSubEntry): Promise<void> {
    if (!this.isSyncEnabled()) throw new Error('YouTube sync is disabled');
    await this.processWebSubEntry(entry, true);
  }

  async handleRelayedWebSubPush(xmlBody: string): Promise<void> {
    const entries = parseRelayedWebSubEntries(xmlBody);
    if (!this.isSyncEnabled()) throw new Error('YouTube sync is disabled');
    for (const entry of entries) await this.processWebSubEntry(entry, true);
  }

  private async processWebSubEntry(entry: WebSubEntry, relayed: boolean): Promise<void> {
    const { videoId, channelId, title, publishedAt } = entry;
    this.logger.log(`⚡ Live WebSub video push event: ${videoId} on channel ${channelId}`);

    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (relayed && !channel?.isActive) return;
    const channelName = channel?.name || 'Channel';
    const channelThumb = channel?.thumbnail || null;
    const category = channel?.category || 'General';

    const visibilityMap = await this.youtubeService.verifyVideosVisibility([videoId], {
      allowShortsOAuth: true,
      expectedChannelId: channelId,
    });
    let visibility = visibilityMap.get(videoId);
    if (relayed && (visibility?.status === 'error' || visibility?.status === 'unavailable') &&
        this.configService.get<string>('productionGeneration') === 'v2') {
      const item = await this.youtubeService.fetchPublicWebSubVideo(videoId, channelId, publishedAt);
      if (item) visibility = { videoId, status: 'eligible', item };
    }

    if (visibility?.status === 'private') {
      if (!relayed) {
        await this.removeConfirmedPrivateVideo(videoId);
      } else {
        const saved = await this.prisma.video.findUnique({
          where: { id: videoId },
          select: { channelId: true },
        });
        if (saved?.channelId === channelId) {
          await this.removeConfirmedPrivateVideo(videoId);
          await this.prisma.webSubPushPending.deleteMany({ where: { videoId, channelId } });
        }
      }
      return;
    }

    if (relayed && (!visibility || visibility.status === 'error' || visibility.status === 'unavailable' || !visibility.item)) {
      // YouTube visibility can lag an upload. Let the relay retry instead of
      // acknowledging an unverified event, including when the API is down.
      throw new Error('YouTube visibility could not be confirmed');
    }

    if (!visibility || visibility.status !== 'eligible' || !visibility.item) {
      this.logger.warn(
        `Skipping WebSub video ${videoId} (visibility: ${visibility?.status || 'unknown'})`,
      );
      return;
    }

    const item = visibility.item;
    if (relayed && item.snippet?.channelId !== channelId) return;
    if (isActiveOrUpcomingBroadcast(item)) {
      this.logger.log(
        `Skipping WebSub broadcast ${videoId}: ${item.snippet?.liveBroadcastContent}`,
      );
      return;
    }

    const snippet = item.snippet;
    const contentDetails = item.contentDetails;
    const stats = item.statistics;

    const duration = this.youtubeService.parseIsoDuration(contentDetails?.duration || '');
    const durationSeconds = this.youtubeService.parseIsoDurationSeconds(contentDetails?.duration || '');
    const hasShortsTag = (snippet?.title || '').toLowerCase().includes('#short') ||
                         (snippet?.description || '').toLowerCase().includes('#short');
    const isSong = isSongChannel(channel?.name, channel?.category);
    const isShort = isSong ? hasShortsTag : ((durationSeconds > 0 && durationSeconds <= 180) || hasShortsTag);
    const videoType = isShort ? 'SHORT' : 'VIDEO';
    const finalCategory = isSong ? 'Songs' : (channel?.category || 'General');
    const thumb =
      snippet?.thumbnails?.maxres?.url ||
      snippet?.thumbnails?.high?.url ||
      snippet?.thumbnails?.medium?.url ||
      `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    const videoMetadata = extractVideoMetadata({
      title: snippet?.title || title,
      description: snippet?.description || '',
      channelTitle: snippet?.channelTitle || channelName,
    });

    const upsert: Prisma.VideoUpsertArgs = {
      where: { id: videoId },
      update: {
        type: videoType,
        title: snippet?.title || title,
        description: item.partialMetadata ? undefined : snippet?.description || '',
        thumbnail: thumb,
        publishedAt: snippet?.publishedAt ? new Date(snippet.publishedAt) : publishedAt,
        duration,
        hasCaptions: youtubeCaptionAvailability({ contentDetails }),
        viewCount: stats?.viewCount ? parseInt(stats.viewCount, 10) : item.partialMetadata ? undefined : 0,
        channelName: snippet?.channelTitle || channelName,
        channelThumbnail: channelThumb,
        category: finalCategory,
        metadata: item.partialMetadata ? undefined : videoMetadata as any,
      },
      create: {
        id: videoId,
        type: videoType,
        title: snippet?.title || title,
        description: snippet?.description || '',
        thumbnail: thumb,
        channelId,
        channelName: snippet?.channelTitle || channelName,
        channelThumbnail: channelThumb,
        publishedAt: snippet?.publishedAt ? new Date(snippet.publishedAt) : publishedAt,
        duration,
        hasCaptions: youtubeCaptionAvailability({ contentDetails }),
        viewCount: stats?.viewCount ? parseInt(stats.viewCount, 10) : 0,
        category,
        metadata: videoMetadata as any,
      },
    };
    if (relayed) {
      const { saved, pushPending } = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.video.findUnique({
          where: { id: videoId },
          select: { id: true, channelId: true },
        });
        if (existing && existing.channelId !== channelId) return { saved: null, pushPending: false };
        const saved = await tx.video.upsert(upsert);
        // The video and its pending notification must commit together. A replay
        // must not drop the push merely because the video already exists.
        const pending = existing
          ? await tx.webSubPushPending.findUnique({ where: { videoId } })
          : await tx.webSubPushPending.create({ data: { videoId, channelId } });
        return { saved, pushPending: pending?.channelId === channelId };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (!saved) return;
      if (pushPending) {
        if (!this.videoPushService) throw new Error('Durable video push service unavailable');
        await this.videoPushService.notifyNewVideoIfEligible(
          this.toVideoPushPayload(saved),
          { requireDurableQueue: true },
        );
        // Redis deduplicates per video. If we crash after enqueue but before
        // deleting the marker, the replay can safely confirm the handoff again.
        await this.prisma.webSubPushPending.deleteMany({ where: { videoId, channelId } });
      }
      this.queueVectorUpsert([saved]);
    } else {
      const existingVideo = await this.prisma.video.findUnique({
        where: { id: videoId },
        select: { id: true },
      });
      const saved = await this.prisma.video.upsert(upsert);
      this.queueVectorUpsert([saved]);
      this.notifyIfNewVideo(existingVideo == null, saved);
    }
    this.logger.log(`✅ Live synced new video ${videoId} via WebSub push`);
    await this.cache?.invalidate('videos', 'channels', 'video-search');
  }

  /**
   * Backfill missing duration & stats for videos with duration = '0:00'
   */
  async backfillVideoMetadata(batchSize = 250) {
    if (!this.youtubeService.hasApiKey()) return;

    try {
      const videos = await this.prisma.video.findMany({
        where: {
          OR: [{ duration: '0:00' }, { duration: '' }],
        },
        take: batchSize,
        select: { id: true, channelName: true, mediaKind: true, curatedAt: true },
      });

      if (!videos.length) return;

      this.logger.log(`Starting metadata backfill for ${videos.length} videos...`);
      const videoIds = videos.map((v) => v.id);
      const updatedForVector: any[] = [];

      for (let i = 0; i < videoIds.length; i += 50) {
        const chunk = videoIds.slice(i, i + 50);
        const visibilityMap = await this.youtubeService.verifyVideosVisibility(chunk);

        for (const [id, visibility] of visibilityMap.entries()) {
          if (visibility.status === 'private') {
            await this.removeConfirmedPrivateVideo(id);
            continue;
          }
          if (visibility.status !== 'eligible' || !visibility.item) {
            continue;
          }
          const item = visibility.item;
          const vObj = videos.find((v) => v.id === id);
          const preserveCurated =
            vObj != null && (vObj.curatedAt != null || vObj.mediaKind !== 'VIDEO');
          const isSong = isSongChannel(vObj?.channelName);
          const contentDetails = item.contentDetails;
          const stats = item.statistics;
          const duration = this.youtubeService.parseIsoDuration(contentDetails?.duration || '');
          const durationSeconds = this.youtubeService.parseIsoDurationSeconds(contentDetails?.duration || '');
          const hasShortsTag = (item.snippet?.title || '').toLowerCase().includes('#short') ||
                               (item.snippet?.description || '').toLowerCase().includes('#short');
          const isShort = isSong ? hasShortsTag : (durationSeconds > 0 && durationSeconds <= 180 || hasShortsTag);

          const updated = await this.prisma.video.update({
            where: { id },
            data: {
              duration: duration !== '0:00' ? duration : undefined,
              hasCaptions: youtubeCaptionAvailability({ contentDetails }),
              viewCount: stats?.viewCount ? parseInt(stats.viewCount, 10) : undefined,
              type: preserveCurated ? undefined : (isShort ? 'SHORT' : (isSong ? 'VIDEO' : undefined)),
              category: preserveCurated ? undefined : (isSong ? 'Songs' : undefined),
            },
          });
          if (isShort || isSong) {
            updatedForVector.push(updated);
          }
        }
        await this.sleep(100);
      }
      this.queueVectorUpsert(updatedForVector);
      this.logger.log(`✅ Metadata backfill completed for ${videos.length} videos.`);
      await this.cache?.invalidate('videos', 'video-search');
    } catch (e: any) {
      this.logger.warn(`Video metadata backfill error: ${e.message}`);
    }
  }

  async syncSingleVideo(videoId: string, force = false) {
    if (!force && !this.isSyncEnabled()) {
      this.logger.log(`YouTube sync disabled; skipping syncSingleVideo(${videoId}).`);
      return null;
    }
    this.logger.log(`Directly syncing video from YouTube: ${videoId}`);
    const existing = await this.prisma.video.findUnique({
      where: { id: videoId },
      select: {
        id: true,
        channelId: true,
        channelName: true,
        channelThumbnail: true,
        category: true,
        sourceVideoId: true,
        metadata: true,
      },
    });
    const customChannelId = this.configService.get<string>('shorts.customChannelId');
    const isHostedOnCustomChannel =
      Boolean(customChannelId) &&
      (Boolean(existing?.sourceVideoId) ||
        (existing?.metadata as any)?.hostedChannelId === customChannelId);
    const expectedChannelId = isHostedOnCustomChannel
      ? customChannelId || undefined
      : existing?.channelId || customChannelId || undefined;
    const visibilityMap = await this.youtubeService.verifyVideosVisibility([videoId], {
      allowShortsOAuth: true,
      expectedChannelId,
    });
    const visibility = visibilityMap.get(videoId);

    if (visibility?.status === 'private') {
      await this.removeConfirmedPrivateVideo(videoId);
      return null;
    }

    if (!visibility || visibility.status !== 'eligible' || !visibility.item) {
      this.logger.warn(
        `Skipping single video sync for ${videoId} (visibility: ${visibility?.status || 'unknown'})`,
      );
      return null;
    }

    const item = visibility.item;
    if (isActiveOrUpcomingBroadcast(item)) {
      this.logger.log(
        `Skipping direct video sync for ${videoId}: ${item.snippet?.liveBroadcastContent}`,
      );
      return null;
    }
    const snippet = item.snippet;
    const contentDetails = item.contentDetails;
    const stats = item.statistics;
    const title = snippet?.title || 'Christian Short';
    const description = snippet?.description || '';
    const channelId = snippet?.channelId || 'UCSaJppP4zb2vivjxYfTqOKw';
    const channelName = snippet?.channelTitle || 'ChristianApp';
    const isSong = isSongChannel(channelName);
    const publishedAt = snippet?.publishedAt ? new Date(snippet.publishedAt) : new Date();
    const duration = this.youtubeService.parseIsoDuration(contentDetails?.duration || 'PT60S');
    const durationSeconds = this.youtubeService.parseIsoDurationSeconds(contentDetails?.duration || 'PT60S');
    const hasShortsTag = title.toLowerCase().includes('#short') || description.toLowerCase().includes('#short');
    const isShort = isSong ? hasShortsTag : ((durationSeconds > 0 && durationSeconds <= 180) || hasShortsTag);
    const finalCategory = isSong ? 'Songs' : 'General';
    const thumb = snippet?.thumbnails?.maxres?.url || snippet?.thumbnails?.high?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    const parsedMeta = this.parseCtMeta(description);
    const hasSourceMeta = Boolean(parsedMeta?.sourceChannelId || parsedMeta?.sourceVideoId);
    const existingHostedChannelId =
      (existing?.metadata as any)?.hostedChannelId ||
      (snippet?.channelId && snippet.channelId === customChannelId ? customChannelId : undefined) ||
      customChannelId ||
      undefined;

    let resolvedChannelId = channelId;
    let resolvedChannelName = channelName;
    let resolvedChannelThumbnail: string | null = existing?.channelThumbnail ?? null;
    let resolvedCategory = finalCategory;
    let resolvedCreateCategory = isSong ? 'Songs' : 'Shorts';
    let resolvedLanguage: string | undefined;

    if (hasSourceMeta) {
      const sourceInfo = await this.resolveCustomShortSource(
        parsedMeta,
        {
          channelId,
          channelName,
          channelThumbnail: resolvedChannelThumbnail,
          category: finalCategory,
        },
        existing,
        existingHostedChannelId,
      );
      resolvedChannelId = sourceInfo.channelId;
      resolvedChannelName = sourceInfo.channelName;
      resolvedChannelThumbnail = sourceInfo.channelThumbnail;
      resolvedCategory = sourceInfo.category;
      resolvedCreateCategory = sourceInfo.category || resolvedCreateCategory;
      resolvedLanguage = sourceInfo.language;
    }

    const extractedMetadata = extractVideoMetadata({
      title,
      description,
      channelTitle: resolvedChannelName,
    });
    const isCustomShort =
      hasSourceMeta ||
      Boolean((existing?.metadata as any)?.isCustomShort) ||
      isHostedOnCustomChannel;
    const videoMetadata: Record<string, any> = isCustomShort
      ? {
          ...(extractedMetadata as Record<string, any>),
          isCustomShort: true,
          ...(existingHostedChannelId ? { hostedChannelId: existingHostedChannelId } : {}),
          ...(resolvedLanguage || (existing?.metadata as any)?.language
            ? { language: resolvedLanguage || (existing?.metadata as any)?.language }
            : {}),
        }
      : (extractedMetadata as Record<string, any>);

    const isNewVideo = existing == null;

    const saved = await this.prisma.video.upsert({
      where: { id: videoId },
      update: {
        type: isShort ? 'SHORT' : 'VIDEO',
        title,
        description,
        thumbnail: thumb,
        channelId: resolvedChannelId,
        channelName: resolvedChannelName,
        ...(resolvedChannelThumbnail !== null ? { channelThumbnail: resolvedChannelThumbnail } : {}),
        category: resolvedCategory,
        publishedAt,
        duration,
        hasCaptions: youtubeCaptionAvailability({ contentDetails }),
        viewCount: stats?.viewCount ? parseInt(stats.viewCount, 10) : 0,
        metadata: videoMetadata as any,
        creatorUserId: parsedMeta?.creatorUserId || undefined,
        creatorName: parsedMeta?.creatorName || undefined,
        creatorEmail: parsedMeta?.creatorEmail || undefined,
        sourceVideoId: parsedMeta?.sourceVideoId || undefined,
        clipStartTime: parsedMeta?.startTime != null ? Number(parsedMeta.startTime) : undefined,
        clipEndTime: parsedMeta?.endTime != null ? Number(parsedMeta.endTime) : undefined,
        cropOffsetX: parsedMeta?.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : undefined,
      },
      create: {
        id: videoId,
        type: isShort ? 'SHORT' : 'VIDEO',
        title,
        description,
        thumbnail: thumb,
        channelId: resolvedChannelId,
        channelName: resolvedChannelName,
        channelThumbnail: resolvedChannelThumbnail,
        publishedAt,
        duration,
        hasCaptions: youtubeCaptionAvailability({ contentDetails }),
        viewCount: stats?.viewCount ? parseInt(stats.viewCount, 10) : 0,
        tags: ['#Shorts'],
        category: resolvedCreateCategory,
        metadata: videoMetadata as any,
        creatorUserId: parsedMeta?.creatorUserId || null,
        creatorName: parsedMeta?.creatorName || null,
        creatorEmail: parsedMeta?.creatorEmail || null,
        sourceVideoId: parsedMeta?.sourceVideoId || null,
        clipStartTime: parsedMeta?.startTime != null ? Number(parsedMeta.startTime) : null,
        clipEndTime: parsedMeta?.endTime != null ? Number(parsedMeta.endTime) : null,
        cropOffsetX: parsedMeta?.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : 0.0,
        clippedAt: parsedMeta ? new Date() : null,
      },
    });
    this.queueVectorUpsert([saved]);
    this.notifyIfNewVideo(isNewVideo, saved);

    // Record in ShortCreation table if creator info is present
    if (isShort && (parsedMeta?.creatorUserId || parsedMeta?.creatorEmail)) {
      try {
        await (this.prisma as any).shortCreation.upsert({
          where: { youtubeVideoId: videoId },
          update: {
            userId: parsedMeta.creatorUserId || undefined,
            userEmail: parsedMeta.creatorEmail || undefined,
            creatorName: parsedMeta.creatorName || undefined,
            youtubeVideoId: videoId,
            sourceVideoId: parsedMeta.sourceVideoId || undefined,
            title,
            description,
            thumbnail: thumb,
            durationSeconds,
            clipStartTime: parsedMeta.startTime != null ? Number(parsedMeta.startTime) : undefined,
            clipEndTime: parsedMeta.endTime != null ? Number(parsedMeta.endTime) : undefined,
            cropOffsetX: parsedMeta.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : undefined,
          },
          create: {
            userId: parsedMeta.creatorUserId || null,
            userEmail: parsedMeta.creatorEmail || null,
            creatorName: parsedMeta.creatorName || null,
            youtubeVideoId: videoId,
            sourceVideoId: parsedMeta.sourceVideoId || null,
            title,
            description,
            thumbnail: thumb,
            durationSeconds,
            clipStartTime: parsedMeta.startTime != null ? Number(parsedMeta.startTime) : null,
            clipEndTime: parsedMeta.endTime != null ? Number(parsedMeta.endTime) : null,
            cropOffsetX: parsedMeta.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : 0.0,
          },
        });
      } catch (scErr: any) {
        this.logger.warn(`ShortCreation record notice: ${scErr.message}`);
      }
    }

    this.logger.log(`✅ Single video synced successfully: ${saved.id} ("${saved.title}")`);
    await this.cache?.invalidate('videos', 'channels', 'video-search');
    return saved;
  }
}

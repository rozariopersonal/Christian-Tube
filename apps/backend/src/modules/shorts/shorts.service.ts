import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { YoutubeService } from '../youtube/youtube.service';
import { VideoVectorService } from '../video-vector/video-vector.service';

export type NormalizedShortStatus = 'SUBMITTED' | 'PUBLISHED' | 'FAILED';

export interface CreateShortRequestDto {
  sourceVideoId: string;
  title: string;
  description?: string;
  clipStartTime: number;
  clipEndTime: number;
  cropOffsetX?: number;
  framingMode?: string;
  creatorName?: string;
  sourceVideoTitle?: string;
  sourceVideoThumbnail?: string;
  sourceChannelId?: string;
  sourceChannelName?: string;
  sourceChannelThumbnail?: string;
  language?: string;
  category?: string;
  userId?: string;
  userEmail?: string;
}

export interface CompleteShortRequestDto {
  requestId: string;
  youtubeVideoId: string;
  description?: string;
  thumbnail?: string;
  durationSeconds?: number;
}

export interface InitiateUploadDto {
  title: string;
  description?: string;
  sourceVideoId?: string;
  clipStartTime?: number;
  clipEndTime?: number;
  cropOffsetX?: number;
  creatorUserId?: string;
  creatorName?: string;
  creatorEmail?: string;
  userId?: string;
  userEmail?: string;
}

export interface QuotaStatusResponse {
  date: string;
  unitsConsumed: number;
  unitsLimit: number;
  unitsRemaining: number;
  uploadAllowed: boolean;
  uploadCostUnits: number;
  nextRetryAfterHours?: number;
  retryAt?: string;
}

@Injectable()
export class ShortsService {
  private readonly logger = new Logger(ShortsService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly youtubeService: YoutubeService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly videoVector?: VideoVectorService,
  ) {}

  private getTodayUtcDateString(): string {
    const now = new Date();
    return now.toISOString().split('T')[0];
  }

  async getQuotaStatus(): Promise<QuotaStatusResponse> {
    const today = this.getTodayUtcDateString();
    const shortsConfig = this.configService.get('shorts') || {};
    const unitsLimit = shortsConfig.dailyQuotaUnits || 10000;
    const uploadCostUnits = shortsConfig.uploadCostUnits || 1600;

    let quotaLog = await this.prisma.dailyQuotaLog.findUnique({
      where: { date: today },
    });

    if (!quotaLog) {
      quotaLog = await this.prisma.dailyQuotaLog.create({
        data: {
          date: today,
          unitsConsumed: 0,
          unitsLimit,
        },
      });
    }

    const unitsRemaining = Math.max(0, unitsLimit - quotaLog.unitsConsumed);
    const uploadAllowed = unitsRemaining >= uploadCostUnits;

    const response: QuotaStatusResponse = {
      date: today,
      unitsConsumed: quotaLog.unitsConsumed,
      unitsLimit,
      unitsRemaining,
      uploadAllowed,
      uploadCostUnits,
    };

    if (!uploadAllowed) {
      // Calculate 5 hours from now or midnight UTC reset
      const retryDate = new Date(Date.now() + 5 * 60 * 60 * 1000);
      response.nextRetryAfterHours = 5;
      response.retryAt = retryDate.toISOString();
    }

    return response;
  }

  async initiateUploadSession(dto: InitiateUploadDto) {
    const quota = await this.getQuotaStatus();
    if (!quota.uploadAllowed) {
      this.logger.warn(`Upload rejected: Daily quota exhausted for ${quota.date} (${quota.unitsConsumed}/${quota.unitsLimit} units used).`);
      return {
        allowed: false,
        reason: 'QUOTA_EXCEEDED',
        message: 'Daily YouTube upload quota reached. Upload scheduled for later.',
        nextRetryAfterHours: quota.nextRetryAfterHours || 5,
        retryAt: quota.retryAt,
      };
    }

    const clientId = this.configService.get<string>('youtubeClientId');
    const clientSecret = this.configService.get<string>('youtubeClientSecret');
    const refreshToken = this.configService.get<string>('youtubeRefreshToken');
    const shortsConfig = this.configService.get('shorts') || {};

    const cleanTitle = (dto.title || 'Inspirational Christian Clip').trim();
    const maxTitleLength = 100 - ' #Shorts'.length;
    const safeTitle = cleanTitle.length > maxTitleLength
      ? `${cleanTitle.substring(0, maxTitleLength - 3)}... #Shorts`
      : `${cleanTitle} #Shorts`;

    // Metadata payload
    const metadataPayload = {
      creatorUserId: dto.creatorUserId || null,
      creatorName: dto.creatorName || 'Anonymous',
      creatorEmail: dto.creatorEmail || '',
      sourceVideoId: dto.sourceVideoId || null,
      startTime: dto.clipStartTime || 0,
      endTime: dto.clipEndTime || 0,
      cropOffsetX: dto.cropOffsetX ?? 0.0,
      clippedAt: new Date().toISOString(),
    };

    const description = [
      dto.description || cleanTitle,
      '',
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      '✂️ Clipped via ChristianApp',
      dto.creatorName ? `👤 Clipped by: ${dto.creatorName}` : '',
      dto.creatorEmail ? `📧 Contact: ${dto.creatorEmail}` : '',
      dto.sourceVideoId ? `📖 Original Video: https://youtube.com/watch?v=${dto.sourceVideoId}` : '',
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      '#Shorts #ChristianApp #Faith #Sermon',
      '',
      `<!-- CT_META: ${JSON.stringify(metadataPayload)} -->`,
    ].filter(Boolean).join('\n');

    // Enforce authentic YouTube OAuth credentials
    if (!clientId || !clientSecret || !refreshToken) {
      this.logger.error('YouTube OAuth credentials or YOUTUBE_REFRESH_TOKEN not configured on backend.');
      throw new BadRequestException(
        'YouTube channel upload is not authorized. YOUTUBE_REFRESH_TOKEN is missing on backend.',
      );
    }

    try {
      const tokenRes = await axios.post(
        'https://oauth2.googleapis.com/token',
        new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }).toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10000,
        },
      );

      const accessToken = tokenRes.data?.access_token;
      if (!accessToken) {
        throw new Error('Failed to obtain YouTube access token from OAuth refresh response');
      }

      const ytRes = await axios.post(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          snippet: {
            title: safeTitle,
            description,
            categoryId: '29', // Nonprofits & Religion
            tags: ['#Shorts', 'Christian', 'Sermon', 'Faith'],
          },
          status: {
            privacyStatus: shortsConfig.defaultPrivacyStatus || 'unlisted',
            selfDeclaredMadeForKids: shortsConfig.selfDeclaredMadeForKids ?? false,
          },
        },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': 'video/mp4',
          },
          timeout: 15000,
        },
      );

      const uploadUrl = ytRes.headers['location'];
      if (!uploadUrl) {
        throw new Error('YouTube did not return upload session URL in Location header');
      }

      this.logger.log(`✅ YouTube Resumable Upload session initialized for: "${safeTitle}"`);
      // NOTE: Quota is incremented in recordCreation (after confirmed upload), not here.

      return {
        allowed: true,
        uploadUrl,
        title: safeTitle,
        customChannelId: shortsConfig.customChannelId,
        metadata: metadataPayload,
      };
    } catch (err: any) {
      this.logger.error(`YouTube upload initiation failed: ${err.message}`);
      throw new BadRequestException(`Could not initiate YouTube upload: ${err.message}`);
    }
  }

  async recordCreation(data: {
    userId?: string;
    userEmail?: string;
    creatorName?: string;
    youtubeVideoId: string;
    sourceVideoId?: string;
    title: string;
    description?: string;
    thumbnail?: string;
    durationSeconds?: number;
    clipStartTime?: number;
    clipEndTime?: number;
    cropOffsetX?: number;
  }) {
    const videoId = data.youtubeVideoId?.trim();
    if (!videoId) {
      throw new BadRequestException('youtubeVideoId is required');
    }

    const visibilityMap = await this.youtubeService.verifyVideosVisibility([videoId], {
      allowShortsOAuth: true,
    });
    const visibility = visibilityMap.get(videoId);

    if (visibility?.status === 'private') {
      await this.prisma.video.deleteMany({ where: { id: videoId } }).catch(() => {});
      await (this.prisma as any).shortCreation
        ?.deleteMany?.({ where: { youtubeVideoId: videoId } })
        .catch(() => {});
      await this.cache?.invalidate('videos', 'channels');
      this.logger.warn(`Rejected private Short creation for video ${videoId}`);
      throw new BadRequestException('Private videos cannot be synced');
    }

    if (visibility?.status === 'error') {
      this.logger.warn(`Visibility check error for Short creation ${videoId}: ${visibility.errorMessage || 'unknown'}`);
      throw new ServiceUnavailableException('Unable to verify video visibility with YouTube');
    }

    if (!visibility || visibility.status !== 'eligible' || !visibility.item) {
      this.logger.warn(`Rejected unverified Short creation for video ${videoId} (status: ${visibility?.status || 'unknown'})`);
      throw new BadRequestException('Video visibility could not be verified on YouTube');
    }

    try {
      // 0. Increment daily quota — charged only when a real YouTube ID is confirmed
      try {
        const quota = await this.getQuotaStatus();
        await this.prisma.dailyQuotaLog.update({
          where: { date: quota.date },
          data: { unitsConsumed: { increment: quota.uploadCostUnits } },
        });
      } catch (quotaErr: any) {
        this.logger.warn(`Could not increment quota on recordCreation: ${quotaErr.message}`);
      }

      // 1. Upsert into ShortCreation tracking table (unique on youtubeVideoId)
      const creation = await this.prisma.shortCreation.upsert({
        where: { youtubeVideoId: data.youtubeVideoId },
        update: {
          userId: data.userId || undefined,
          userEmail: data.userEmail || undefined,
          creatorName: data.creatorName || undefined,
          youtubeVideoId: data.youtubeVideoId,
          sourceVideoId: data.sourceVideoId || undefined,
          title: data.title,
          description: data.description,
          thumbnail: data.thumbnail,
          durationSeconds: data.durationSeconds || 60,
          clipStartTime: data.clipStartTime,
          clipEndTime: data.clipEndTime,
          cropOffsetX: data.cropOffsetX ?? 0.0,
        },
        create: {
          // id auto-generated via @default(uuid()); youtubeVideoId is the unique key
          userId: data.userId || null,
          userEmail: data.userEmail || null,
          creatorName: data.creatorName || null,
          youtubeVideoId: data.youtubeVideoId,
          sourceVideoId: data.sourceVideoId || null,
          title: data.title,
          description: data.description,
          thumbnail: data.thumbnail,
          durationSeconds: data.durationSeconds || 60,
          clipStartTime: data.clipStartTime,
          clipEndTime: data.clipEndTime,
          cropOffsetX: data.cropOffsetX ?? 0.0,
        },
      });

      // 2. Also immediately upsert into Video table so it appears in the Community Feed instantly
      try {
        let channelId = this.configService.get<string>('shorts.customChannelId') || 'UCSaJppP4zb2vivjxYfTqOKw';
        let channelName = 'Community Shorts';
        let channelThumbnail: string | null = null;
        let category = 'General';

        if (data.sourceVideoId) {
          const sourceVideo = await this.prisma.video.findUnique({
            where: { id: data.sourceVideoId },
            include: { channel: true },
          });
          if (sourceVideo) {
            channelId = sourceVideo.channelId || channelId;
            channelName = sourceVideo.channelName || channelName;
            channelThumbnail = sourceVideo.channelThumbnail || null;
            category = sourceVideo.category || category;
          }
        }

        await this.prisma.channel.upsert({
          where: { id: channelId },
          update: {},
          create: {
            id: channelId,
            name: channelName,
            thumbnail: channelThumbnail,
            isActive: true,
            category,
          },
        });

        const savedShort = await this.prisma.video.upsert({
          where: { id: data.youtubeVideoId },
          update: {
            type: 'SHORT',
            title: data.title,
            description: data.description || '',
            thumbnail: data.thumbnail || `https://img.youtube.com/vi/${data.youtubeVideoId}/hqdefault.jpg`,
            creatorUserId: data.userId || undefined,
            creatorName: data.creatorName || undefined,
            creatorEmail: data.userEmail || undefined,
            sourceVideoId: data.sourceVideoId || undefined,
            clipStartTime: data.clipStartTime != null ? Number(data.clipStartTime) : undefined,
            clipEndTime: data.clipEndTime != null ? Number(data.clipEndTime) : undefined,
            cropOffsetX: data.cropOffsetX != null ? Number(data.cropOffsetX) : 0.0,
            clippedAt: new Date(),
            category,
          },
          create: {
            id: data.youtubeVideoId,
            type: 'SHORT',
            title: data.title,
            description: data.description || '',
            thumbnail: data.thumbnail || `https://img.youtube.com/vi/${data.youtubeVideoId}/hqdefault.jpg`,
            channelId,
            channelName,
            channelThumbnail,
            publishedAt: new Date(),
            duration: `PT${data.durationSeconds || 60}S`,
            viewCount: 0,
            tags: ['#Shorts', 'Christian'],
            creatorUserId: data.userId || null,
            creatorName: data.creatorName || null,
            creatorEmail: data.userEmail || null,
            sourceVideoId: data.sourceVideoId || null,
            clipStartTime: data.clipStartTime != null ? Number(data.clipStartTime) : null,
            clipEndTime: data.clipEndTime != null ? Number(data.clipEndTime) : null,
            cropOffsetX: data.cropOffsetX != null ? Number(data.cropOffsetX) : 0.0,
            clippedAt: new Date(),
            category,
          },
        });
        this.videoVector?.upsertVideos([savedShort]).catch((e: any) => {
          this.logger.warn(`Upstash vector upsert failed for short ${savedShort.id}: ${e?.message || e}`);
        });
        this.logger.log(`✅ Short automatically mirrored to Video feed: ${data.youtubeVideoId} ("${data.title}")`);
        await this.cache?.invalidate('videos', 'channels', 'video-search');
      } catch (feedErr: any) {
        this.logger.warn(`Could not mirror short creation to Video feed: ${feedErr.message}`);
      }

      return creation;
    } catch (e: any) {
      this.logger.warn(`recordCreation notice: ${e.message}`);
      return null;
    }
  }

  private normalizeShortStatus(rawStatus?: string | null): NormalizedShortStatus {
    switch ((rawStatus || '').toUpperCase()) {
      case 'PUBLISHED':
        return 'PUBLISHED';
      case 'FAILED':
        return 'FAILED';
      default:
        return 'SUBMITTED';
    }
  }

  private formatShortRequest(
    req: any,
    overrides?: {
      thumbnailUrl?: string | null;
      description?: string | null;
      sourceChannelId?: string | null;
      sourceChannelName?: string | null;
      sourceChannelThumbnail?: string | null;
      language?: string | null;
      category?: string | null;
    },
  ) {
    const rawStatus = req.status || 'PENDING';
    const status = this.normalizeShortStatus(rawStatus);
    const youtubeVideoId = req.publishedYoutubeId ?? null;
    const publishedAt =
      status === 'PUBLISHED'
        ? new Date(req.processedAt || req.updatedAt || req.createdAt || Date.now()).toISOString()
        : null;
    const thumbnailUrl =
      overrides?.thumbnailUrl ??
      (youtubeVideoId
        ? `https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg`
        : req.sourceVideoThumbnail ?? null);

    return {
      id: youtubeVideoId || req.id,
      requestId: req.id,
      youtubeVideoId,
      sourceVideoId: req.sourceVideoId ?? null,
      sourceVideoTitle: req.sourceVideoTitle ?? null,
      sourceVideoThumbnail: req.sourceVideoThumbnail ?? null,
      thumbnailUrl,
      sourceChannelId: req.sourceChannelId ?? overrides?.sourceChannelId ?? null,
      sourceChannelName: req.sourceChannelName ?? overrides?.sourceChannelName ?? null,
      sourceChannelThumbnail: req.sourceChannelThumbnail ?? overrides?.sourceChannelThumbnail ?? null,
      language: req.language ?? overrides?.language ?? null,
      category: req.category ?? overrides?.category ?? null,
      title: req.title,
      description: req.description ?? overrides?.description ?? '',
      creatorName: req.creatorName ?? null,
      creatorEmail: req.userEmail ?? null,
      clipStartTime: req.clipStartTime ?? null,
      clipEndTime: req.clipEndTime ?? null,
      durationSeconds: req.durationSeconds ?? 60,
      cropOffsetX: req.cropOffsetX ?? 0.0,
      framingMode: req.framingMode || 'portrait9x16',
      status,
      rawStatus,
      errorMessage: req.errorMessage ?? null,
      createdAt: req.createdAt ? new Date(req.createdAt).toISOString() : new Date().toISOString(),
      publishedAt,
      isPublished: status === 'PUBLISHED',
    };
  }

  async createRequest(dto: CreateShortRequestDto) {
    const sourceVideoId = dto?.sourceVideoId?.trim();
    if (!sourceVideoId) {
      throw new BadRequestException('sourceVideoId is required');
    }

    const title = dto?.title?.trim();
    if (!title) {
      throw new BadRequestException('title is required');
    }

    const isBlank = (v: unknown) =>
      v === undefined ||
      v === null ||
      typeof v === 'boolean' ||
      (typeof v === 'string' && v.trim() === '');
    const clipStartTime = isBlank(dto?.clipStartTime) ? NaN : Number(dto.clipStartTime);
    const clipEndTime = isBlank(dto?.clipEndTime) ? NaN : Number(dto.clipEndTime);

    if (!Number.isFinite(clipStartTime) || !Number.isFinite(clipEndTime)) {
      throw new BadRequestException('clipStartTime and clipEndTime must be valid numbers');
    }
    if (clipStartTime < 0) {
      throw new BadRequestException('clipStartTime must be >= 0');
    }
    const clipDuration = clipEndTime - clipStartTime;
    if (clipDuration < 1 || clipDuration > 180) {
      throw new BadRequestException(
        'Clip duration (clipEndTime - clipStartTime) must be between 1 and 180 seconds',
      );
    }
    const durationSeconds = Math.round(clipDuration);

    const sourceVideo = await this.prisma.video.findUnique({
      where: { id: sourceVideoId },
      include: { channel: true },
    });

    const sourceVideoTitle = sourceVideo?.title || dto.sourceVideoTitle?.trim() || title;
    const sourceVideoThumbnail =
      sourceVideo?.thumbnail || dto.sourceVideoThumbnail?.trim() || null;
    const sourceChannelId =
      sourceVideo?.channelId ||
      sourceVideo?.channel?.id ||
      dto.sourceChannelId?.trim() ||
      null;
    const sourceChannelName =
      sourceVideo?.channelName ||
      sourceVideo?.channel?.name ||
      dto.sourceChannelName?.trim() ||
      null;
    const sourceChannelThumbnail =
      sourceVideo?.channelThumbnail ||
      sourceVideo?.channel?.thumbnail ||
      dto.sourceChannelThumbnail?.trim() ||
      null;
    const language =
      sourceVideo?.channel?.language ||
      (sourceVideo?.metadata as any)?.language ||
      dto.language?.trim() ||
      null;
    const category =
      sourceVideo?.category ||
      sourceVideo?.channel?.category ||
      dto.category?.trim() ||
      null;
    const cropOffsetX =
      dto.cropOffsetX != null && Number.isFinite(Number(dto.cropOffsetX))
        ? Number(dto.cropOffsetX)
        : 0.0;
    const framingMode = dto.framingMode?.trim() || 'portrait9x16';

    const created = await this.prisma.shortRequest.create({
      data: {
        status: 'PENDING',
        userId: dto.userId || null,
        userEmail: dto.userEmail || null,
        creatorName: dto.creatorName?.trim() || null,
        sourceVideoId,
        sourceVideoTitle,
        sourceVideoThumbnail,
        sourceChannelId,
        sourceChannelName,
        sourceChannelThumbnail,
        language,
        category,
        title,
        description: dto.description?.trim() || null,
        clipStartTime,
        clipEndTime,
        durationSeconds,
        cropOffsetX,
        framingMode,
      },
    });

    return this.formatShortRequest(created);
  }

  async cancelRequest(id: string, userId?: string, email?: string) {
    const requestId = id?.trim();
    if (!requestId) {
      throw new BadRequestException('Request ID is required');
    }

    const existing = await this.prisma.shortRequest.findUnique({
      where: { id: requestId },
    });
    if (!existing) {
      throw new NotFoundException('Short request not found');
    }

    const matchesUserId = Boolean(userId && existing.userId && existing.userId === userId);
    const matchesEmail = Boolean(
      email && existing.userEmail && existing.userEmail.toLowerCase() === email.toLowerCase(),
    );
    if (!matchesUserId && !matchesEmail) {
      throw new ForbiddenException('You do not have permission to cancel this short request');
    }

    if (existing.status === 'PUBLISHED') {
      throw new BadRequestException('Published short requests cannot be cancelled');
    }

    await this.prisma.shortRequest.delete({
      where: { id: requestId },
    });

    return { deleted: true, id: requestId };
  }

  async completeRequest(dto: CompleteShortRequestDto) {
    const requestId = dto?.requestId?.trim();
    const youtubeVideoId = dto?.youtubeVideoId?.trim();
    if (!requestId) {
      throw new BadRequestException('requestId is required');
    }
    if (!youtubeVideoId) {
      throw new BadRequestException('youtubeVideoId is required');
    }

    const shortReq = await this.prisma.shortRequest.findUnique({
      where: { id: requestId },
    });
    if (!shortReq) {
      throw new NotFoundException(`ShortRequest ${requestId} not found`);
    }

    if (
      shortReq.status === 'PUBLISHED' &&
      shortReq.publishedYoutubeId &&
      shortReq.publishedYoutubeId !== youtubeVideoId
    ) {
      throw new BadRequestException(
        'ShortRequest is already published with a different YouTube video ID',
      );
    }

    const alreadyPublishedSameVideo =
      shortReq.status === 'PUBLISHED' && shortReq.publishedYoutubeId === youtubeVideoId;

    const customChannelId = this.configService.get<string>('shorts.customChannelId') || null;
    let channelId = shortReq.sourceChannelId || null;
    let channelName = shortReq.sourceChannelName || null;
    let channelThumbnail = shortReq.sourceChannelThumbnail || null;
    let language = shortReq.language || null;
    let category = shortReq.category || null;

    if ((!channelId || !channelName || !language || !category) && shortReq.sourceVideoId) {
      const sourceVideo = await this.prisma.video
        .findUnique({
          where: { id: shortReq.sourceVideoId },
          include: { channel: true },
        })
        .catch(() => null);
      if (sourceVideo) {
        channelId = channelId || sourceVideo.channelId || sourceVideo.channel?.id || null;
        channelName = channelName || sourceVideo.channelName || sourceVideo.channel?.name || null;
        channelThumbnail =
          channelThumbnail ?? sourceVideo.channelThumbnail ?? sourceVideo.channel?.thumbnail ?? null;
        language =
          language || sourceVideo.channel?.language || (sourceVideo.metadata as any)?.language || null;
        category = category || sourceVideo.category || sourceVideo.channel?.category || null;
      }
    }

    const resolvedChannelId = channelId || customChannelId || 'UCSaJppP4zb2vivjxYfTqOKw';
    const resolvedChannelName = channelName || 'Community Shorts';
    const resolvedCategory = category || 'General';

    await this.prisma.channel?.upsert?.({
      where: { id: resolvedChannelId },
      update: {},
      create: {
        id: resolvedChannelId,
        name: resolvedChannelName,
        thumbnail: channelThumbnail,
        isActive: true,
        category: resolvedCategory,
        language,
      },
    });

    const thumbnail =
      dto.thumbnail?.trim() || `https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg`;
    const description = dto.description ?? shortReq.description ?? '';
    const durationSeconds =
      dto.durationSeconds && dto.durationSeconds > 0
        ? Math.round(dto.durationSeconds)
        : shortReq.durationSeconds || 60;
    const duration = `PT${durationSeconds}S`;
    const now = new Date();
    const metadata = {
      language,
      isCustomShort: true,
      hostedChannelId: customChannelId,
    };

    const savedShort = await this.prisma.video.upsert({
      where: { id: youtubeVideoId },
      update: {
        type: 'SHORT',
        title: shortReq.title,
        description,
        thumbnail,
        channelId: resolvedChannelId,
        channelName: resolvedChannelName,
        channelThumbnail,
        sourceVideoId: shortReq.sourceVideoId,
        creatorUserId: shortReq.userId,
        creatorName: shortReq.creatorName,
        creatorEmail: shortReq.userEmail,
        clipStartTime: shortReq.clipStartTime,
        clipEndTime: shortReq.clipEndTime,
        cropOffsetX: shortReq.cropOffsetX,
        clippedAt: now,
        category: resolvedCategory,
        metadata: metadata as any,
      },
      create: {
        id: youtubeVideoId,
        type: 'SHORT',
        title: shortReq.title,
        description,
        thumbnail,
        channelId: resolvedChannelId,
        channelName: resolvedChannelName,
        channelThumbnail,
        publishedAt: now,
        duration,
        viewCount: 0,
        tags: ['#Shorts', 'Christian'],
        sourceVideoId: shortReq.sourceVideoId,
        creatorUserId: shortReq.userId,
        creatorName: shortReq.creatorName,
        creatorEmail: shortReq.userEmail,
        clipStartTime: shortReq.clipStartTime,
        clipEndTime: shortReq.clipEndTime,
        cropOffsetX: shortReq.cropOffsetX,
        clippedAt: now,
        category: resolvedCategory,
        metadata: metadata as any,
      },
    });

    const creation = await this.prisma.shortCreation.upsert({
      where: { youtubeVideoId },
      update: {
        userId: shortReq.userId || undefined,
        userEmail: shortReq.userEmail || undefined,
        creatorName: shortReq.creatorName || undefined,
        youtubeVideoId,
        sourceVideoId: shortReq.sourceVideoId,
        title: shortReq.title,
        description,
        thumbnail,
        durationSeconds,
        clipStartTime: shortReq.clipStartTime,
        clipEndTime: shortReq.clipEndTime,
        cropOffsetX: shortReq.cropOffsetX,
      },
      create: {
        userId: shortReq.userId || null,
        userEmail: shortReq.userEmail || null,
        creatorName: shortReq.creatorName || null,
        youtubeVideoId,
        sourceVideoId: shortReq.sourceVideoId,
        title: shortReq.title,
        description,
        thumbnail,
        durationSeconds,
        clipStartTime: shortReq.clipStartTime,
        clipEndTime: shortReq.clipEndTime,
        cropOffsetX: shortReq.cropOffsetX,
      },
    });

    if (!alreadyPublishedSameVideo) {
      try {
        const quota = await this.getQuotaStatus();
        await this.prisma.dailyQuotaLog.update({
          where: { date: quota.date },
          data: { unitsConsumed: { increment: quota.uploadCostUnits } },
        });
      } catch (quotaErr: any) {
        this.logger.warn(`Could not increment quota on completeRequest: ${quotaErr.message}`);
      }
    }

    const updatedRequest = await this.prisma.shortRequest.update({
      where: { id: requestId },
      data: {
        status: 'PUBLISHED',
        publishedYoutubeId: youtubeVideoId,
        processedAt: now,
        errorMessage: null,
      },
    });

    this.videoVector?.upsertVideos([savedShort]).catch((e: any) => {
      this.logger.warn(`Upstash vector upsert failed for short ${savedShort.id}: ${e?.message || e}`);
    });
    await this.cache?.invalidate('videos', 'channels', 'video-search');

    this.logger.log(
      `✅ ShortRequest ${requestId} completed and published as ${youtubeVideoId} (channel=${resolvedChannelId})`,
    );

    return {
      success: true,
      request: this.formatShortRequest(updatedRequest, {
        thumbnailUrl: thumbnail,
        description,
        sourceChannelId: resolvedChannelId,
        sourceChannelName: resolvedChannelName,
        sourceChannelThumbnail: channelThumbnail,
        language,
        category: resolvedCategory,
      }),
      video: savedShort,
      creation,
    };
  }

  async getMyCreations(userId?: string, email?: string) {
    if (!userId && !email) {
      return [];
    }

    const shortRequestOr: any[] = [];
    const shortCreationOr: any[] = [];
    const videoOr: any[] = [];
    if (userId) {
      shortRequestOr.push({ userId });
      shortCreationOr.push({ userId });
      videoOr.push({ creatorUserId: userId });
    }
    if (email) {
      shortRequestOr.push({ userEmail: email });
      shortCreationOr.push({ userEmail: email });
      videoOr.push({ creatorEmail: email });
    }

    try {
      const [requests, creations, videos] = await Promise.all([
        (this.prisma as any).shortRequest?.findMany?.({
          where: { OR: shortRequestOr },
          orderBy: { createdAt: 'desc' },
        })?.catch(() => []) ?? Promise.resolve([]),
        (this.prisma as any).shortCreation?.findMany?.({
          where: { OR: shortCreationOr },
          orderBy: { createdAt: 'desc' },
        })?.catch(() => []) ?? Promise.resolve([]),
        this.prisma.video
          .findMany({
            where: {
              type: 'SHORT',
              OR: videoOr,
            },
            orderBy: { createdAt: 'desc' },
          })
          .catch(() => []),
      ]);

      const creationsByYtId = new Map<string, any>();
      for (const c of creations) {
        if (c?.youtubeVideoId && !creationsByYtId.has(c.youtubeVideoId)) {
          creationsByYtId.set(c.youtubeVideoId, c);
        }
      }

      const videosByYtId = new Map<string, any>();
      for (const v of videos) {
        if (v?.id && !videosByYtId.has(v.id)) {
          videosByYtId.set(v.id, v);
        }
      }

      const seenYoutubeIds = new Set<string>();
      const results: any[] = [];

      for (const req of requests) {
        const ytId = req.publishedYoutubeId || null;
        if (ytId) {
          if (seenYoutubeIds.has(ytId)) continue;
          seenYoutubeIds.add(ytId);
        }
        const matchingCreation = ytId ? creationsByYtId.get(ytId) : undefined;
        const matchingVideo = ytId ? videosByYtId.get(ytId) : undefined;
        results.push(
          this.formatShortRequest(req, {
            thumbnailUrl:
              matchingCreation?.thumbnail ||
              matchingVideo?.thumbnail ||
              (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : req.sourceVideoThumbnail ?? null),
            description: matchingCreation?.description ?? matchingVideo?.description ?? req.description ?? '',
            sourceChannelId: matchingVideo?.channelId ?? null,
            sourceChannelName: matchingVideo?.channelName ?? null,
            sourceChannelThumbnail: matchingVideo?.channelThumbnail ?? null,
            language: (matchingVideo?.metadata as any)?.language ?? null,
            category: matchingVideo?.category ?? null,
          }),
        );
      }

      for (const c of creations) {
        if (!c?.youtubeVideoId || seenYoutubeIds.has(c.youtubeVideoId)) continue;
        seenYoutubeIds.add(c.youtubeVideoId);
        const matchingVideo = videosByYtId.get(c.youtubeVideoId);
        const createdIso = c.createdAt
          ? new Date(c.createdAt).toISOString()
          : new Date().toISOString();
        results.push({
          id: c.youtubeVideoId,
          requestId: null,
          youtubeVideoId: c.youtubeVideoId,
          sourceVideoId: c.sourceVideoId ?? null,
          sourceVideoTitle: null,
          sourceVideoThumbnail: null,
          thumbnailUrl:
            c.thumbnail ||
            matchingVideo?.thumbnail ||
            `https://img.youtube.com/vi/${c.youtubeVideoId}/hqdefault.jpg`,
          sourceChannelId: matchingVideo?.channelId ?? null,
          sourceChannelName: matchingVideo?.channelName ?? null,
          sourceChannelThumbnail: matchingVideo?.channelThumbnail ?? null,
          language: (matchingVideo?.metadata as any)?.language ?? null,
          category: matchingVideo?.category ?? null,
          title: c.title,
          description: c.description || '',
          creatorName: c.creatorName ?? null,
          creatorEmail: c.userEmail ?? null,
          clipStartTime: c.clipStartTime ?? null,
          clipEndTime: c.clipEndTime ?? null,
          durationSeconds: c.durationSeconds || 60,
          cropOffsetX: c.cropOffsetX ?? 0.0,
          framingMode: 'portrait9x16',
          status: 'PUBLISHED' as NormalizedShortStatus,
          rawStatus: 'PUBLISHED',
          errorMessage: null,
          createdAt: createdIso,
          publishedAt: createdIso,
          isPublished: true,
        });
      }

      for (const v of videos) {
        if (!v?.id || seenYoutubeIds.has(v.id)) continue;
        seenYoutubeIds.add(v.id);
        const createdIso = v.createdAt
          ? new Date(v.createdAt).toISOString()
          : v.publishedAt
            ? new Date(v.publishedAt).toISOString()
            : new Date().toISOString();
        const publishedIso = v.publishedAt
          ? new Date(v.publishedAt).toISOString()
          : createdIso;
        results.push({
          id: v.id,
          requestId: null,
          youtubeVideoId: v.id,
          sourceVideoId: v.sourceVideoId ?? null,
          sourceVideoTitle: null,
          sourceVideoThumbnail: null,
          thumbnailUrl: v.thumbnail || `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`,
          sourceChannelId: v.channelId ?? null,
          sourceChannelName: v.channelName ?? null,
          sourceChannelThumbnail: v.channelThumbnail ?? null,
          language: (v.metadata as any)?.language ?? null,
          category: v.category ?? null,
          title: v.title,
          description: v.description || '',
          creatorName: v.creatorName ?? null,
          creatorEmail: v.creatorEmail ?? null,
          clipStartTime: v.clipStartTime ?? null,
          clipEndTime: v.clipEndTime ?? null,
          durationSeconds: 60,
          cropOffsetX: v.cropOffsetX ?? 0.0,
          framingMode: 'portrait9x16',
          status: 'PUBLISHED' as NormalizedShortStatus,
          rawStatus: 'PUBLISHED',
          errorMessage: null,
          createdAt: createdIso,
          publishedAt: publishedIso,
          isPublished: true,
        });
      }

      results.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      return results;
    } catch (e: any) {
      this.logger.error(`getMyCreations error: ${e.message}`);
      return [];
    }
  }

  async cleanupLegacyShorts() {
    try {
      // 1. Capture synthetic IDs first, then delete from DB & Upstash Vector
      const legacyWhere = {
        OR: [
          { id: { startsWith: 'short_' } },
          { id: { startsWith: 'mock_' } },
          { id: { startsWith: 'local_' } },
          { type: 'SHORT' as const, channelId: { startsWith: 'UC_ChristianTube' } },
        ],
      };
      const legacyRows = await this.prisma.video.findMany({
        where: legacyWhere,
        select: { id: true },
      });
      const legacyIds = legacyRows.map((r) => r.id);

      const deletedVideos = await this.prisma.video.deleteMany({
        where: legacyWhere,
      });

      if (legacyIds.length > 0) {
        this.videoVector?.deleteIds(legacyIds).catch((e: any) => {
          this.logger.warn(`Upstash cleanup failed for legacy shorts: ${e?.message || e}`);
        });
      }

      // 2. Delete any mock creations
      const deletedCreations = await (this.prisma as any).shortCreation.deleteMany({
        where: {
          OR: [
            { youtubeVideoId: { startsWith: 'short_' } },
            { youtubeVideoId: { startsWith: 'mock_' } },
            { youtubeVideoId: { startsWith: 'local_' } },
          ],
        },
      }).catch(() => ({ count: 0 }));

      this.logger.log(`🧹 Cleaned up legacy/mock shorts: ${deletedVideos.count} videos, ${deletedCreations.count} creations.`);
      await this.cache?.invalidate('videos', 'channels', 'video-search');
      return {
        success: true,
        deletedVideos: deletedVideos.count,
        deletedCreations: deletedCreations.count,
        message: 'All virtual/mock shorts removed from database. Feed now exclusively serves authentic YouTube shorts.',
      };
    } catch (e: any) {
      this.logger.error(`cleanupLegacyShorts error: ${e.message}`);
      return { success: false, error: e.message };
    }
  }
}

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { publicChannelVideoItem, publicWatchItem } from './youtube-public-watch';
import { isAllowedV2WebSubOrigin } from './websub-origin';

export const STRICT_YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
export const YOUTUBE_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

export function parseYoutubeVideoInput(raw: string): {
  videoId: string | null;
  isPlaylistOnly: boolean;
} {
  const clean = (raw || '').trim();
  if (!clean) return { videoId: null, isPlaylistOnly: false };

  if (STRICT_YOUTUBE_ID_RE.test(clean) && /[0-9_-]/.test(clean)) {
    return { videoId: clean, isPlaylistOnly: false };
  }

  let normalized = clean;
  if (!/^https?:\/\//i.test(normalized) && /(?:youtube\.com|youtu\.be)/i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const uri = new URL(normalized);
    const host = uri.hostname.toLowerCase();
    const isYtHost =
      host === 'youtu.be' ||
      host.endsWith('.youtu.be') ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com');
    if (!isYtHost) return { videoId: null, isPlaylistOnly: false };

    const vParam = uri.searchParams.get('v')?.trim() ?? '';
    if (STRICT_YOUTUBE_ID_RE.test(vParam)) {
      return { videoId: vParam, isPlaylistOnly: false };
    }

    const segs = uri.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const candidate = segs[0]?.trim() ?? '';
      if (STRICT_YOUTUBE_ID_RE.test(candidate)) {
        return { videoId: candidate, isPlaylistOnly: false };
      }
    }

    if (segs.length >= 2 && ['shorts', 'live', 'embed', 'v'].includes(segs[0].toLowerCase())) {
      const candidate = segs[1].trim();
      if (STRICT_YOUTUBE_ID_RE.test(candidate)) {
        return { videoId: candidate, isPlaylistOnly: false };
      }
    }

    if (
      (uri.pathname.toLowerCase().includes('playlist') || uri.searchParams.has('list')) &&
      !vParam
    ) {
      return { videoId: null, isPlaylistOnly: true };
    }
  } catch {
    // Not a URL
  }
  return { videoId: null, isPlaylistOnly: false };
}

export interface ExtractedVideo {
  videoId: string;
  title: string;
  thumbnail: string;
  duration?: string;
  durationSeconds?: number;
  viewCount?: number;
  publishedAt?: Date;
  isLiveOrUpcoming?: boolean;
  videoType: 'VIDEO' | 'SHORT';
}

export interface ScrapeTabOptions {
  maxBatches?: number;
  /** Called for each fetched page. Return `false` to stop pagination early (e.g., incremental sync). */
  onPage?: (videos: ExtractedVideo[], batchIndex: number) => Promise<boolean | void>;
  delayMs?: number;
  retryDelayMs?: number;
}

export interface ScrapeTabResult {
  videos: ExtractedVideo[];
  exhausted: boolean;
  stoppedEarly: boolean;
  batchesProcessed: number;
  error?: string;
}

export type VideoVisibilityStatus = 'eligible' | 'private' | 'unavailable' | 'error';

export interface VideoVisibilityResult {
  videoId: string;
  status: VideoVisibilityStatus;
  item?: any;
  errorMessage?: string;
}

export interface VerifyVideosVisibilityOptions {
  /**
   * When true, if the public API-key lookup omits a video and Shorts OAuth is configured,
   * query with the Shorts channel OAuth token strictly for videos owned by `shorts.customChannelId`.
   */
  allowShortsOAuth?: boolean;
  /**
   * Optional channel ID associated with the caller context. When provided, Shorts OAuth is
   * only attempted if it matches `shorts.customChannelId`.
   */
  expectedChannelId?: string;
}

export function classifyVideoVisibility(item: any): VideoVisibilityStatus {
  if (!item) return 'unavailable';
  const privacyStatus = item.status?.privacyStatus;
  if (privacyStatus === 'private') return 'private';
  if (privacyStatus === 'public' || privacyStatus === 'unlisted') return 'eligible';
  return 'unavailable';
}

export function parseIsoDurationSeconds(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseIsoDuration(duration: string): string {
  if (!duration) return '0:00';
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '0:00';
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);

  const secStr = seconds.toString().padStart(2, '0');
  if (hours > 0) {
    const minStr = minutes.toString().padStart(2, '0');
    return `${hours}:${minStr}:${secStr}`;
  }
  return `${minutes}:${secStr}`;
}

export function parseTextDurationToSeconds(text: string): number {
  if (!text) return 0;
  const parts = text.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.length === 3) {
    return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
  }
  if (parts.length === 2) {
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }
  return 0;
}

export function parseRelativeTimeToDate(text: string): Date | null {
  if (!text || typeof text !== 'string') return null;
  const str = text
    .toLowerCase()
    .replace('streamed', '')
    .replace('premiered', '')
    .replace('live stream', '')
    .replace('scheduled', '')
    .trim();
  const now = Date.now();

  if (str === 'yesterday') {
    return new Date(now - 86400 * 1000);
  }

  const match = str.match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i);
  if (!match) return null;

  const count = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();

  switch (unit) {
    case 'second':
      return new Date(now - count * 1000);
    case 'minute':
      return new Date(now - count * 60 * 1000);
    case 'hour':
      return new Date(now - count * 3600 * 1000);
    case 'day':
      return new Date(now - count * 86400 * 1000);
    case 'week':
      return new Date(now - count * 7 * 86400 * 1000);
    case 'month':
      return new Date(now - count * 30 * 86400 * 1000);
    case 'year':
      return new Date(now - count * 365 * 86400 * 1000);
    default:
      return null;
  }
}

function parseValidDate(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Resolves when a YouTube video actually became publicly available.
 * For completed Premieres and Livestreams, `liveStreamingDetails.actualStartTime`
 * reflects when the broadcast aired rather than when it was originally uploaded
 * or scheduled (`snippet.publishedAt`).
 */
export function resolveYoutubePublishedAt(item: any, fallback: Date = new Date()): Date {
  return (
    parseValidDate(item?.liveStreamingDetails?.actualStartTime) ??
    parseValidDate(item?.snippet?.publishedAt) ??
    fallback
  );
}

export function parseViewsTextToNumber(text: string): number {
  if (!text || typeof text !== 'string') return 0;
  const clean = text
    .toLowerCase()
    .replace(/views?/g, '')
    .replace(/watching/g, '')
    .trim();
  if (!clean || clean === 'no') return 0;

  if (clean.endsWith('b')) {
    const val = parseFloat(clean.slice(0, -1).trim());
    return isNaN(val) ? 0 : Math.round(val * 1000000000);
  }
  if (clean.endsWith('m')) {
    const val = parseFloat(clean.slice(0, -1).trim());
    return isNaN(val) ? 0 : Math.round(val * 1000000);
  }
  if (clean.endsWith('k')) {
    const val = parseFloat(clean.slice(0, -1).trim());
    return isNaN(val) ? 0 : Math.round(val * 1000);
  }
  const digits = clean.replace(/[^0-9]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function extractVideosFromRichContents(contents: any[]): { videos: ExtractedVideo[]; nextContinuationToken?: string } {
  const videos: ExtractedVideo[] = [];
  let nextContinuationToken: string | undefined;

  for (const item of contents) {
    if (item.continuationItemRenderer) {
      const token =
        item.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token ||
        item.continuationItemRenderer?.continuationCommand?.token;
      if (token) nextContinuationToken = token;
      continue;
    }

    const content = item.richItemRenderer?.content || item;

    // 1. Modern lockupViewModel (YouTube 2024+ channel videos grid)
    if (content.lockupViewModel) {
      const vm = content.lockupViewModel;
      const videoId =
        vm.contentId ||
        vm.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId;
      if (!videoId) continue;

      const title =
        vm.metadata?.lockupMetadataViewModel?.title?.content ||
        vm.rendererContext?.accessibilityContext?.label ||
        'Video';

      const overlays = vm.contentImage?.thumbnailViewModel?.overlays || [];
      let durationText = '';
      let isLiveOrUpcoming = false;
      for (const ov of overlays) {
        const badges = ov?.thumbnailBottomOverlayViewModel?.badges;
        const badgeList = Array.isArray(badges) ? badges : [badges];
        for (const b of badgeList) {
          const t = b?.thumbnailBadgeViewModel?.text;
          const style = b?.thumbnailBadgeViewModel?.badgeStyle || '';
          if (/LIVE|UPCOMING|PREMIERE/i.test(style) || /^(LIVE|UPCOMING|PREMIERE)$/i.test(t || '')) {
            isLiveOrUpcoming = true;
          }
          if (typeof t === 'string' && /^\d{1,3}(?::\d{2}){1,2}$/.test(t.trim())) {
            durationText = t.trim();
          }
        }
      }

      const durationSeconds = parseTextDurationToSeconds(durationText);
      const duration = durationText || '0:00';
      const titleLower = title.toLowerCase();
      const hasShortsTag = titleLower.includes('#short');
      const isShort =
        vm.contentType === 'LOCKUP_CONTENT_TYPE_SHORTS' ||
        (durationSeconds > 0 && durationSeconds <= 180) ||
        hasShortsTag;
      const videoType: 'VIDEO' | 'SHORT' = isShort ? 'SHORT' : 'VIDEO';

      let viewCount = 0;
      let publishedAt: Date | undefined;

      const metaRows =
        vm.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows ||
        vm.metadata?.lockupMetadataViewModel?.metadataRows ||
        [];

      for (const row of metaRows) {
        const parts = row?.metadataParts || [];
        for (const p of parts) {
          const t = p?.text?.content || p?.accessibilityLabel || '';
          if (!t || typeof t !== 'string') continue;
          const lower = t.toLowerCase();
          if (!viewCount && (lower.includes('view') || /^\d+(\.\d+)?[kmb]?$/i.test(lower.trim()))) {
            viewCount = parseViewsTextToNumber(t);
          }
          if (!publishedAt && (lower.includes('ago') || lower === 'yesterday')) {
            const parsed = parseRelativeTimeToDate(t);
            if (parsed) publishedAt = parsed;
          }
        }
      }

      const thumbSources = vm.contentImage?.thumbnailViewModel?.image?.sources || [];
      const thumb =
        thumbSources[thumbSources.length - 1]?.url ||
        `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

      videos.push({
        videoId,
        title,
        thumbnail: thumb,
        duration,
        durationSeconds,
        viewCount,
        publishedAt,
        isLiveOrUpcoming,
        videoType,
      });
      continue;
    }

    // 2. Modern shortsLockupViewModel
    if (content.shortsLockupViewModel) {
      const vm = content.shortsLockupViewModel;
      const videoId =
        vm.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
        (typeof vm.entityId === 'string' ? vm.entityId.replace('shorts-shelf-item-', '') : null);
      if (!videoId) continue;

      const title = vm.overlayMetadata?.primaryText?.content || 'Short';
      const thumbSources = vm.thumbnail?.sources || [];
      const thumb =
        thumbSources[thumbSources.length - 1]?.url ||
        `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

      let viewCount = 0;
      const secText = vm.overlayMetadata?.secondaryText?.content || '';
      if (secText) {
        viewCount = parseViewsTextToNumber(secText);
      }

      videos.push({
        videoId,
        title,
        thumbnail: thumb,
        duration: '0:30',
        durationSeconds: 30,
        viewCount,
        videoType: 'SHORT',
      });
      continue;
    }

    // 3. Legacy videoRenderer / gridVideoRenderer
    const renderer = content.videoRenderer || content.gridVideoRenderer;
    if (renderer && renderer.videoId) {
      const videoId = renderer.videoId;
      const title =
        renderer.title?.runs?.map((r: any) => r.text).join('') ||
        renderer.title?.simpleText ||
        'Video';
      const durationText =
        renderer.lengthText?.simpleText ||
        renderer.thumbnailOverlays?.find((o: any) => o.thumbnailOverlayTimeStatusRenderer)
          ?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText ||
        '';
      const timeStatus = renderer.thumbnailOverlays?.find((o: any) => o.thumbnailOverlayTimeStatusRenderer)
        ?.thumbnailOverlayTimeStatusRenderer?.style || '';
      const isLiveOrUpcoming = Boolean(renderer.isLive || renderer.upcomingEventData || /LIVE|UPCOMING|PREMIERE/i.test(timeStatus));
      const durationSeconds = /^\d{1,3}(?::\d{2}){1,2}$/.test(durationText.trim())
        ? parseTextDurationToSeconds(durationText) : 0;
      const duration = durationText.trim() || '0:00';
      const titleLower = title.toLowerCase();
      const hasShortsTag = titleLower.includes('#short');
      const isShort = (durationSeconds > 0 && durationSeconds <= 180) || hasShortsTag;
      const videoType: 'VIDEO' | 'SHORT' = isShort ? 'SHORT' : 'VIDEO';
      const thumb =
        renderer.thumbnail?.thumbnails?.slice(-1)[0]?.url ||
        `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
      const viewCountText = renderer.viewCountText?.simpleText || '';
      const viewCount = parseInt(viewCountText.replace(/[^0-9]/g, ''), 10) || 0;

      videos.push({
        videoId,
        title,
        thumbnail: thumb,
        duration,
        durationSeconds,
        viewCount,
        isLiveOrUpcoming,
        videoType,
      });
    }
  }

  return { videos, nextContinuationToken };
}

@Injectable()
export class YoutubeService {
  private readonly logger = new Logger(YoutubeService.name);
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('youtubeApiKey') || '';
  }

  hasApiKey(): boolean {
    return !!this.apiKey;
  }

  parseIsoDuration(duration: string): string {
    return parseIsoDuration(duration);
  }

  parseIsoDurationSeconds(duration: string): number {
    return parseIsoDurationSeconds(duration);
  }

  /**
   * Fetch official channel metadata from YouTube Data API v3
   */
  async fetchChannelMetadata(channelId: string) {
    try {
      if (this.apiKey) {
        const url = `https://www.googleapis.com/youtube/v3/channels?key=${this.apiKey}&id=${encodeURIComponent(channelId)}&part=snippet,statistics`;
        const res = await axios.get(url, { timeout: 8000 });
        const item = res.data?.items?.[0];
        if (item) {
          const snippet = item.snippet;
          const stats = item.statistics;
          return {
            title: snippet?.title,
            thumbnail:
              snippet?.thumbnails?.high?.url ||
              snippet?.thumbnails?.medium?.url ||
              snippet?.thumbnails?.default?.url,
            description: snippet?.description || null,
            subscriberCount: stats?.subscriberCount ? String(stats.subscriberCount) : null,
          };
        }
      }

      // Web Scraper metadata fallback
      const targetUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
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
        const titleMatch =
          html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
          html.match(/<title>([^<]+)<\/title>/i);
        const title = titleMatch ? titleMatch[1].replace(' - YouTube', '').trim() : undefined;

        const thumbMatch =
          html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
          html.match(/"avatar":{"thumbnails":\[{"url":"([^"]+)"/i);
        const thumbnail = thumbMatch ? thumbMatch[1] : undefined;

        const descMatch =
          html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i) ||
          html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
        const description = descMatch ? descMatch[1] : undefined;

        return { title, thumbnail, description, subscriberCount: null };
      }
    } catch (e: any) {
      this.logger.warn(`Could not fetch channel metadata for ${channelId}: ${e.message}`);
    }
    return null;
  }

  /**
   * Fetch 50 items from YouTube Uploads Playlist
   */
  async fetchPlaylistItems(playlistId: string, pageToken?: string) {
    const playlistUrl = `https://www.googleapis.com/youtube/v3/playlistItems?key=${this.apiKey}&playlistId=${playlistId}&part=snippet,contentDetails&maxResults=50${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const res = await axios.get(playlistUrl, { timeout: 12000 });
    return {
      items: res.data?.items || [],
      nextPageToken: res.data?.nextPageToken,
    };
  }

  hasShortsOAuth(): boolean {
    const clientId = this.configService.get<string>('youtubeClientId');
    const clientSecret = this.configService.get<string>('youtubeClientSecret');
    const refreshToken = this.configService.get<string>('youtubeRefreshToken');
    const customChannelId = this.configService.get<string>('shorts.customChannelId');
    return !!(clientId && clientSecret && refreshToken && customChannelId);
  }

  private async getShortsOAuthAccessToken(): Promise<string> {
    const clientId = this.configService.get<string>('youtubeClientId');
    const clientSecret = this.configService.get<string>('youtubeClientSecret');
    const refreshToken = this.configService.get<string>('youtubeRefreshToken');
    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error('Shorts OAuth credentials are not configured');
    }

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
      throw new Error('Failed to obtain YouTube OAuth access token');
    }
    return accessToken;
  }

  private async fetchVideosBatch(videoIds: string[], accessToken?: string): Promise<Map<string, any>> {
    const map = new Map<string, any>();
    if (!videoIds.length) return map;

    const idsStr = videoIds.map((id) => encodeURIComponent(id)).join(',');
    const detailsUrl = accessToken
      ? `https://www.googleapis.com/youtube/v3/videos?id=${idsStr}&part=snippet,contentDetails,statistics,status,liveStreamingDetails`
      : `https://www.googleapis.com/youtube/v3/videos?key=${this.apiKey}&id=${idsStr}&part=snippet,contentDetails,statistics,status,liveStreamingDetails`;

    const res = await axios.get(detailsUrl, {
      ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
      timeout: 12000,
    });

    for (const it of res.data?.items || []) {
      map.set(it.id, it);
    }
    return map;
  }

  /**
   * Fetch multi-ID video details (durations, statistics, snippet, status) in batches of 50.
   */
  async fetchVideosDetails(videoIds: string[]): Promise<Map<string, any>> {
    const map = new Map<string, any>();
    const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
    if (!uniqueIds.length || !this.apiKey) return map;

    try {
      for (let i = 0; i < uniqueIds.length; i += 50) {
        const chunk = uniqueIds.slice(i, i + 50);
        const batchMap = await this.fetchVideosBatch(chunk);
        for (const [id, item] of batchMap.entries()) {
          map.set(id, item);
        }
      }
    } catch (e: any) {
      this.logger.warn(`Error fetching video details: ${e.message}`);
    }
    return map;
  }

  /**
   * Verify visibility for one or more video IDs in batched `videos.list` calls (part=...,status).
   * Distinguishes `eligible` (public/unlisted), `private` (confirmed private),
   * `unavailable` (omitted or unverified status), and `error` (missing key / network / quota error).
   */
  async verifyVideosVisibility(
    videoIds: string[],
    options: VerifyVideosVisibilityOptions = {},
  ): Promise<Map<string, VideoVisibilityResult>> {
    const results = new Map<string, VideoVisibilityResult>();
    const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
    if (!uniqueIds.length) return results;

    const customChannelId = this.configService.get<string>('shorts.customChannelId');
    const canUseShortsOAuth =
      !!options.allowShortsOAuth &&
      this.hasShortsOAuth() &&
      (!options.expectedChannelId || options.expectedChannelId === customChannelId);

    if (!this.apiKey && !canUseShortsOAuth) {
      for (const id of uniqueIds) {
        results.set(id, {
          videoId: id,
          status: 'error',
          errorMessage: 'YouTube API key is not configured',
        });
      }
      return results;
    }

    const unresolvedForOAuth: string[] = [];

    if (this.apiKey) {
      for (let i = 0; i < uniqueIds.length; i += 50) {
        const chunk = uniqueIds.slice(i, i + 50);
        try {
          const batchMap = await this.fetchVideosBatch(chunk);
          for (const id of chunk) {
            const item = batchMap.get(id);
            if (!item) {
              results.set(id, { videoId: id, status: 'unavailable' });
              if (canUseShortsOAuth) {
                unresolvedForOAuth.push(id);
              }
            } else {
              const status = classifyVideoVisibility(item);
              results.set(id, { videoId: id, status, item: status === 'eligible' ? item : undefined });
            }
          }
        } catch (e: any) {
          this.logger.warn(`Visibility check failed for batch (${chunk.length} IDs): ${e.message}`);
          for (const id of chunk) {
            results.set(id, {
              videoId: id,
              status: 'error',
              errorMessage: e.message,
            });
          }
        }
      }
    } else if (canUseShortsOAuth) {
      unresolvedForOAuth.push(...uniqueIds);
    }

    if (canUseShortsOAuth && unresolvedForOAuth.length > 0) {
      try {
        const accessToken = await this.getShortsOAuthAccessToken();
        for (let i = 0; i < unresolvedForOAuth.length; i += 50) {
          const chunk = unresolvedForOAuth.slice(i, i + 50);
          try {
            const oauthMap = await this.fetchVideosBatch(chunk, accessToken);
            for (const id of chunk) {
              const item = oauthMap.get(id);
              if (!item) {
                results.set(id, { videoId: id, status: 'unavailable' });
                continue;
              }
              // Reuse Shorts OAuth only for videos owned by the configured Shorts channel
              if (customChannelId && item.snippet?.channelId && item.snippet.channelId !== customChannelId) {
                results.set(id, { videoId: id, status: 'unavailable' });
                continue;
              }
              const status = classifyVideoVisibility(item);
              results.set(id, { videoId: id, status, item: status === 'eligible' ? item : undefined });
            }
          } catch (oauthBatchErr: any) {
            this.logger.warn(`Shorts OAuth visibility check failed: ${oauthBatchErr.message}`);
            for (const id of chunk) {
              results.set(id, {
                videoId: id,
                status: 'error',
                errorMessage: oauthBatchErr.message,
              });
            }
          }
        }
      } catch (tokenErr: any) {
        this.logger.warn(`Shorts OAuth token error during visibility check: ${tokenErr.message}`);
        for (const id of unresolvedForOAuth) {
          results.set(id, {
            videoId: id,
            status: 'error',
            errorMessage: tokenErr.message,
          });
        }
      }
    }

    return results;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isRetryableError(err: any): boolean {
    const status = err?.response?.status;
    if (status) {
      return status === 429 || status >= 500;
    }
    return true;
  }

  private async withRetry<T>(
    fn: () => Promise<T>,
    label: string,
    maxAttempts = 3,
    baseDelayMs = 400,
  ): Promise<T> {
    let lastError: any;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        if (attempt >= maxAttempts || !this.isRetryableError(err)) {
          throw err;
        }
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        this.logger.warn(
          `${label} failed (attempt ${attempt}/${maxAttempts}): ${err.message}. Retrying in ${delay}ms...`,
        );
        await this.sleep(delay);
      }
    }
    throw lastError;
  }

  private normalizeTabOptions(maxBatchesOrOptions?: number | ScrapeTabOptions): ScrapeTabOptions {
    if (typeof maxBatchesOrOptions === 'number') {
      return { maxBatches: maxBatchesOrOptions };
    }
    return maxBatchesOrOptions || {};
  }

  /**
   * Unified InnerTube tab scraper with retry, exponential backoff, and per-page streaming.
   */
  private async scrapeChannelTab(
    channelId: string,
    tabPath: 'videos' | 'shorts' | 'streams',
    tabTitle: string,
    options: ScrapeTabOptions = {},
    defaultVideoType?: 'VIDEO' | 'SHORT',
  ): Promise<ScrapeTabResult> {
    const maxBatches = options.maxBatches ?? 500;
    const delayMs = options.delayMs ?? 150;
    const retryDelayMs = options.retryDelayMs ?? 400;
    const allVideos: ExtractedVideo[] = [];
    let batchesProcessed = 0;
    let exhausted = false;
    let stoppedEarly = false;
    let errorMsg: string | undefined;

    const mapPage = (items: ExtractedVideo[]) =>
      defaultVideoType ? items.map((v) => ({ ...v, videoType: defaultVideoType })) : items;

    try {
      const targetUrl = `https://www.youtube.com/channel/${channelId}/${tabPath}`;
      const res = await this.withRetry(
        () =>
          axios.get(targetUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            timeout: 12000,
          }),
        `scrapeChannelTab(${channelId}/${tabPath})`,
        3,
        retryDelayMs,
      );

      const html = res.data;
      if (typeof html !== 'string') {
        return { videos: allVideos, exhausted: false, stoppedEarly: false, batchesProcessed: 0, error: 'Non-string HTML response' };
      }

      const jsonMatch = html.match(/var ytInitialData = ({[\s\S]*?});<\/script>/);
      if (!jsonMatch) {
        return { videos: allVideos, exhausted: false, stoppedEarly: false, batchesProcessed: 0, error: 'ytInitialData not found' };
      }

      const data = JSON.parse(jsonMatch[1]);
      const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
      const tab = tabs.find((t: any) => t.tabRenderer?.title?.toLowerCase() === tabTitle);

      if (!tab) {
        return { videos: allVideos, exhausted: true, stoppedEarly: false, batchesProcessed: 0 };
      }

      const contents =
        tab?.tabRenderer?.content?.richGridRenderer?.contents ||
        (tabPath === 'videos'
          ? data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[1]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.gridRenderer?.items
          : undefined) ||
        [];

      const firstPage = extractVideosFromRichContents(contents);
      const firstMapped = mapPage(firstPage.videos);
      batchesProcessed = 1;
      allVideos.push(...firstMapped);

      if (options.onPage) {
        const shouldContinue = await options.onPage(firstMapped, batchesProcessed);
        if (shouldContinue === false) {
          stoppedEarly = true;
        }
      }

      let nextContinuationToken = firstPage.nextContinuationToken;

      while (!stoppedEarly && nextContinuationToken && batchesProcessed < maxBatches) {
        if (delayMs > 0) {
          await this.sleep(delayMs);
        }
        batchesProcessed++;
        try {
          const browseRes = await this.withRetry(
            () =>
              axios.post(
                'https://www.youtube.com/youtubei/v1/browse',
                {
                  context: { client: { clientName: 'WEB', clientVersion: '2.20240301.00.00' } },
                  continuation: nextContinuationToken,
                },
                {
                  headers: {
                    'User-Agent':
                      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                  },
                  timeout: 12000,
                },
              ),
            `scrapeChannelTab(${channelId}/${tabPath}) page ${batchesProcessed}`,
            3,
            retryDelayMs,
          );

          const actions = browseRes.data?.onResponseReceivedActions || [];
          const continuationItems = actions[0]?.appendContinuationItemsAction?.continuationItems || [];
          const pageResult = extractVideosFromRichContents(continuationItems);
          const mapped = mapPage(pageResult.videos);
          allVideos.push(...mapped);
          nextContinuationToken = pageResult.nextContinuationToken;

          if (options.onPage) {
            const shouldContinue = await options.onPage(mapped, batchesProcessed);
            if (shouldContinue === false) {
              stoppedEarly = true;
              break;
            }
          }
        } catch (pageErr: any) {
          errorMsg = pageErr?.message || 'Pagination error';
          this.logger.warn(
            `Web scraper ${tabPath} pagination stopped at batch ${batchesProcessed} for ${channelId}: ${errorMsg}`,
          );
          break;
        }
      }

      exhausted = !nextContinuationToken && !errorMsg && !stoppedEarly;
    } catch (err: any) {
      errorMsg = err?.message || 'Scrape error';
      this.logger.warn(`Web scraper ${tabPath} error for ${channelId}: ${errorMsg}`);
    }

    return {
      videos: allVideos,
      exhausted,
      stoppedEarly,
      batchesProcessed,
      error: errorMsg,
    };
  }

  /**
   * Scrape channel /videos tab with InnerTube continuation support
   */
  async scrapeChannelVideosTab(
    channelId: string,
    maxBatchesOrOptions: number | ScrapeTabOptions = 10,
  ): Promise<ScrapeTabResult> {
    return this.scrapeChannelTab(channelId, 'videos', 'videos', this.normalizeTabOptions(maxBatchesOrOptions));
  }

  /**
   * Scrape channel /shorts tab
   */
  async scrapeChannelShortsTab(
    channelId: string,
    maxBatchesOrOptions: number | ScrapeTabOptions = 10,
  ): Promise<ScrapeTabResult> {
    return this.scrapeChannelTab(channelId, 'shorts', 'shorts', this.normalizeTabOptions(maxBatchesOrOptions));
  }

  /**
   * Scrape channel /streams tab (Live broadcasts and recordings)
   */
  async scrapeChannelStreamsTab(
    channelId: string,
    maxBatchesOrOptions: number | ScrapeTabOptions = 50,
  ): Promise<ScrapeTabResult> {
    return this.scrapeChannelTab(
      channelId,
      'streams',
      'live',
      this.normalizeTabOptions(maxBatchesOrOptions),
      'VIDEO',
    );
  }

  /**
   * Scrape Atom RSS Feed (top 15 latest uploads)
   */
  async scrapeRssFeed(channelId: string): Promise<ExtractedVideo[]> {
    const videos: ExtractedVideo[] = [];
    try {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
      const res = await axios.get(feedUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/xml,text/xml,*/*',
        },
        timeout: 10000,
      });

      const xml = res.data;
      if (xml && typeof xml === 'string') {
        const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
        for (const entryXml of entryMatches) {
          const videoIdMatch = entryXml.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
          const videoId = videoIdMatch ? videoIdMatch[1].trim() : null;
          if (!videoId) continue;

          const titleMatch = entryXml.match(/<title>([\s\S]*?)<\/title>/);
          const title = titleMatch ? titleMatch[1].trim() : 'Video';

          const publishedMatch = entryXml.match(/<published>([^<]+)<\/published>/);
          const publishedAt = publishedMatch ? new Date(publishedMatch[1].trim()) : new Date();

          const thumbMatch = entryXml.match(/<media:thumbnail\s+url="([^"]+)"/);
          const thumbnail = thumbMatch
            ? thumbMatch[1]
            : `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

          const hasShortsTag = title.toLowerCase().includes('#short');
          const videoType = hasShortsTag ? 'SHORT' : 'VIDEO';

          videos.push({
            videoId,
            title,
            thumbnail,
            publishedAt,
            videoType,
          });
        }
      }
    } catch (e: any) {
      this.logger.warn(`RSS feed sync error for ${channelId}: ${e.message}`);
    }
    return videos;
  }

  // Verify recent uploads against public YouTube sources during API outages.
  async fetchPublicWebSubVideo(videoId: string, channelId: string, publishedAt: Date) {
    if (!STRICT_YOUTUBE_ID_RE.test(videoId) || !/^UC[A-Za-z0-9_-]{22}$/.test(channelId) ||
        !Number.isFinite(publishedAt.getTime())) return null;
    // The signed event supplies the timestamp. RSS can lag or omit uploads,
    // so verify public visibility and ownership with the player or channel listing.
    try {
      const response = await axios.get<string>(`https://www.youtube.com/watch?v=${videoId}`, {
        responseType: 'text', timeout: 12000, maxContentLength: 5 * 1024 * 1024,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      const item = typeof response.data === 'string'
        ? publicWatchItem(response.data, videoId, channelId, publishedAt)
        : null;
      if (item) return item;
    } catch (error: unknown) {
      const failure = error as { response?: { status?: number }; code?: string } | null;
      const status = failure?.response?.status;
      const code = failure?.code && /^[A-Z0-9_]{1,40}$/.test(failure.code) ? failure.code : 'unknown';
      this.logger.warn(`Public WebSub video verification failed (status=${status ?? 'none'}, code=${code})`);
    }
    // Some hosts cannot access watch pages. A matching public channel listing
    // with a resolved duration supplies a second independent visibility check.
    try {
      const listing = await this.scrapeChannelVideosTab(channelId, { maxBatches: 1 });
      const video = listing.videos.find((v) => v.videoId === videoId);
      return video ? publicChannelVideoItem(video, videoId, channelId, publishedAt) : null;
    } catch {
      this.logger.warn('Public WebSub channel listing verification failed');
      return null;
    }
  }

  /**
   * Subscribe a channel to Google WebSub Hub
   */
  async subscribeChannelToWebSub(channelId: string, mode: 'subscribe' | 'unsubscribe' = 'subscribe') {
    try {
      const configuredOrigin = this.configService.get<string>('apiBaseUrl');
      const isProductionV2 = this.configService.get<string>('productionGeneration') === 'v2';
      if (isProductionV2 && !YOUTUBE_CHANNEL_ID_RE.test(channelId)) {
        this.logger.warn('Skipping V2 WebSub subscription for an invalid channel ID');
        return false;
      }
        if (isProductionV2 && !isAllowedV2WebSubOrigin(configuredOrigin, process.env.PROD_V2_WEB_SUB_ORIGIN)) {
        this.logger.warn('Skipping V2 WebSub subscription: V2 callback origin is not configured');
        return false;
      }
      if (isProductionV2 && !process.env.WEB_SUB_V2_SECRET) {
        this.logger.warn('Skipping V2 WebSub subscription: signing secret is missing');
        return false;
      }
      const apiBaseUrl = configuredOrigin || 'https://christianapp-zjdh.onrender.com';
      const callbackUrl = `${apiBaseUrl.replace(/\/$/, '')}/sync/webhook`;
      const topicUrl = `https://www.youtube.com/xml/feeds/videos.xml?channel_id=${channelId}`;

      const params = new URLSearchParams({
        'hub.callback': callbackUrl,
        'hub.mode': mode,
        'hub.topic': topicUrl,
        'hub.lease_seconds': '864000', // 10 days
      });

      if (isProductionV2) params.set('hub.secret', process.env.WEB_SUB_V2_SECRET);
      const res = await axios.post('https://pubsubhubbub.appspot.com/subscribe', params.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10000,
      });

      this.logger.log(`Google WebSub ${mode} request submitted for channel ${channelId} (Status: ${res.status})`);
      return true;
    } catch (err: any) {
      this.logger.warn(`Google WebSub ${mode} error for channel ${channelId}: ${err.message}`);
      return false;
    }
  }

  async fetchChannelThumbnails(channelIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const unique = Array.from(new Set(channelIds.filter(Boolean)));
    if (!unique.length || !this.apiKey) return map;

    try {
      for (let i = 0; i < unique.length; i += 50) {
        const idsStr = unique.slice(i, i + 50).map(encodeURIComponent).join(',');
        const url = `https://www.googleapis.com/youtube/v3/channels?key=${this.apiKey}&id=${idsStr}&part=snippet`;
        const res = await axios.get(url, { timeout: 8000 });
        for (const ch of res.data?.items || []) {
          const thumb =
            ch.snippet?.thumbnails?.medium?.url ||
            ch.snippet?.thumbnails?.default?.url ||
            ch.snippet?.thumbnails?.high?.url;
          if (ch.id && thumb) map.set(ch.id, thumb);
        }
      }
    } catch (e: any) {
      this.logger.warn(`fetchChannelThumbnails warning: ${e.message}`);
    }
    return map;
  }

  async resolveVideoForCuration(videoIdOrUrl: string): Promise<{
    id: string;
    title: string;
    description: string;
    thumbnail: string;
    channelId: string;
    channelName: string;
    channelThumbnail: string | null;
    publishedAt: Date;
    duration: string;
    durationSeconds: number;
    viewCount: number;
    tags: string[];
    embeddable: boolean;
  }> {
    const parsed = parseYoutubeVideoInput(videoIdOrUrl);
    if (parsed.isPlaylistOnly) {
      throw new BadRequestException('Paste a YouTube video link (playlists are not imported)');
    }
    const videoId = parsed.videoId;
    if (!videoId) {
      throw new BadRequestException('Invalid YouTube video URL or 11-character video ID');
    }

    const visMap = await this.verifyVideosVisibility([videoId]);
    const vis = visMap.get(videoId);

    if (vis?.status === 'private') {
      throw new BadRequestException('This YouTube video is private and cannot be added');
    }
    if (vis?.status === 'unavailable') {
      throw new BadRequestException('This YouTube video is unavailable or deleted');
    }

    if (vis?.status === 'eligible' && vis.item) {
      const item = vis.item;
      const liveState = item.snippet?.liveBroadcastContent;
      if (liveState === 'live' || liveState === 'upcoming') {
        throw new BadRequestException(
          'Active or upcoming YouTube livestreams cannot be added until the broadcast ends',
        );
      }

      const snippet = item.snippet || {};
      const stats = item.statistics || {};
      const ytChannelId = snippet.channelId || '';
      const thumbMap = ytChannelId
        ? await this.fetchChannelThumbnails([ytChannelId])
        : new Map<string, string>();
      const isoDuration = item.contentDetails?.duration || '';
      const duration = parseIsoDuration(isoDuration);
      const durationSeconds = parseIsoDurationSeconds(isoDuration);
      const thumbnail =
        snippet.thumbnails?.maxres?.url ||
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

      return {
        id: videoId,
        title: snippet.title || 'Untitled Video',
        description: snippet.description || '',
        thumbnail,
        channelId: ytChannelId,
        channelName: snippet.channelTitle || 'YouTube',
        channelThumbnail: thumbMap.get(ytChannelId) ?? null,
        publishedAt: resolveYoutubePublishedAt(item),
        duration,
        durationSeconds,
        viewCount: stats.viewCount ? parseInt(stats.viewCount, 10) || 0 : 0,
        tags: Array.isArray(snippet.tags) ? snippet.tags.slice(0, 15) : [],
        embeddable: item.status?.embeddable !== false,
      };
    }

    // Fallback: oEmbed when API key is missing/throttled
    try {
      const [oembedRes, watchDurationSeconds] = await Promise.all([
        axios.get(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          { timeout: 8000 },
        ),
        this.fetchDurationSecondsFromWatchPage(videoId),
      ]);
      const data = oembedRes.data || {};
      return {
        id: videoId,
        title: data.title || 'YouTube Video',
        description: '',
        thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        channelId: '',
        channelName: data.author_name || 'YouTube',
        channelThumbnail: null,
        publishedAt: new Date(),
        duration: this.formatDurationSeconds(watchDurationSeconds),
        durationSeconds: watchDurationSeconds,
        viewCount: 0,
        tags: [],
        embeddable: true,
      };
    } catch {
      throw new BadRequestException('Could not verify this YouTube video');
    }
  }

  private formatDurationSeconds(totalSeconds: number): string {
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
      return '0:00';
    }
    const sec = Math.floor(totalSeconds);
    const hours = Math.floor(sec / 3600);
    const minutes = Math.floor((sec % 3600) / 60);
    const seconds = sec % 60;
    const pad2 = (n: number) => n.toString().padStart(2, '0');
    if (hours > 0) {
      return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
    }
    return `${minutes}:${pad2(seconds)}`;
  }

  private async fetchDurationSecondsFromWatchPage(videoId: string): Promise<number> {
    try {
      const res = await axios.get<string>(`https://www.youtube.com/watch?v=${videoId}`, {
        timeout: 4000,
        responseType: 'text',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      const html = typeof res.data === 'string' ? res.data : '';
      const lengthMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
      if (lengthMatch) {
        const parsed = parseInt(lengthMatch[1], 10);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
      const metaMatch = html.match(/itemprop=["']duration["'][^>]*content=["'](PT[^"']+)["']/i);
      if (metaMatch) {
        const parsed = parseIsoDurationSeconds(metaMatch[1]);
        if (parsed > 0) return parsed;
      }
    } catch {
      // Best-effort fallback only
    }
    return 0;
  }

  async searchVideos(query: string): Promise<Array<{
    id: string;
    title: string;
    thumbnail: string;
    channelId: string;
    channelName: string;
    channelThumbnail: string | null;
    duration: string;
    durationSeconds: number;
    viewCount: number;
    publishedAtLabel: string;
    publishedAt: string;
    videoType: 'VIDEO' | 'SHORT';
    embeddable: boolean;
  }>> {
    const clean = (query || '').trim();
    if (!clean) return [];

    const parsed = parseYoutubeVideoInput(clean);
    if (parsed.isPlaylistOnly) {
      throw new BadRequestException('Paste a YouTube video link (playlists are not imported)');
    }
    if (parsed.videoId) {
      const resolved = await this.resolveVideoForCuration(parsed.videoId);
      const isShort = resolved.durationSeconds > 0 && resolved.durationSeconds <= 90;
      return [
        {
          id: resolved.id,
          title: resolved.title,
          thumbnail: resolved.thumbnail,
          channelId: resolved.channelId,
          channelName: resolved.channelName,
          channelThumbnail: resolved.channelThumbnail,
          duration: resolved.duration,
          durationSeconds: resolved.durationSeconds,
          viewCount: resolved.viewCount,
          publishedAtLabel: '',
          publishedAt: resolved.publishedAt.toISOString(),
          videoType: isShort ? 'SHORT' : 'VIDEO',
          embeddable: resolved.embeddable,
        },
      ];
    }

    return [];
  }
}

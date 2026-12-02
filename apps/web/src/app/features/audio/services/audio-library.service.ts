import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import {
  AudioBrowseParams,
  AudioBrowseResponse,
  AudioCatalog,
  AudioEditorialCollection,
  AudioSearchParams,
  AudioSearchResponse,
  AudioSeries,
  AudioStreamResolution,
  AudioTrack,
  normalizeAudioSeries,
  normalizeAudioTrack,
} from '../models/audio.model';

const EXPIRY_BUFFER_MS = 15_000;

export function isAudioComUrl(url?: string | null): boolean {
  if (!url) return false;
  return /(?:^|\/\/|\.)audio\.com(?:\/|$)/i.test(url);
}

export function isStreamUrlExpired(
  url?: string | null,
  expiresAt?: number,
  nowMs = Date.now(),
): boolean {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0) {
    const expiresAtMs = expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
    if (nowMs >= expiresAtMs - EXPIRY_BUFFER_MS) {
      return true;
    }
  }

  if (!url) return true;

  try {
    const parsed = new URL(url);
    const amzDate = parsed.searchParams.get('X-Amz-Date');
    const amzExpires = parsed.searchParams.get('X-Amz-Expires');
    if (amzDate && amzExpires) {
      const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/i.exec(amzDate);
      const ttlSec = Number(amzExpires);
      if (m && Number.isFinite(ttlSec)) {
        const signedMs = Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6]),
        );
        if (nowMs >= signedMs + ttlSec * 1000 - EXPIRY_BUFFER_MS) {
          return true;
        }
      }
    }

    const expiresParam = parsed.searchParams.get('Expires') ?? parsed.searchParams.get('expires');
    if (expiresParam && /^\d+$/.test(expiresParam)) {
      const expNum = Number(expiresParam);
      const expMs = expNum < 1e12 ? expNum * 1000 : expNum;
      if (nowMs >= expMs - EXPIRY_BUFFER_MS) {
        return true;
      }
    }
  } catch {
    // non-URL or relative URL; treat as not expired unless missing
  }

  return false;
}

@Injectable({ providedIn: 'root' })
export class AudioLibraryService {
  private readonly api = inject(ApiService);
  private readonly streamCache = new Map<string, AudioStreamResolution>();

  readonly seriesList = signal<AudioSeries[]>([]);
  readonly collections = signal<AudioEditorialCollection[]>([]);
  readonly catalog = signal<AudioCatalog | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async loadCatalog(force = false): Promise<void> {
    await this.fetchCatalog(force);
  }

  async fetchCatalog(force = false): Promise<AudioCatalog> {
    if (!force && this.catalog() && this.seriesList().length > 0) {
      return this.catalog()!;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const raw = await firstValueFrom(
        this.api.get<Record<string, unknown>>('/api/audio/catalog'),
      );
      const catalog = this.normalizeCatalogResponse(raw);
      this.seriesList.set(catalog.series);
      this.collections.set(catalog.collections ?? []);
      this.catalog.set(catalog);
      return catalog;
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load audio library',
      );
      return {
        series: this.seriesList(),
        collections: this.collections(),
      };
    } finally {
      this.loading.set(false);
    }
  }

  async fetchSeries(id: string): Promise<AudioSeries | null> {
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: Record<string, unknown> } | Record<string, unknown>>(
          `/api/audio/series/${encodeURIComponent(id)}`,
        ),
      );
      const raw =
        res && typeof res === 'object' && 'data' in res && res.data && typeof res.data === 'object'
          ? (res.data as Record<string, unknown>)
          : (res as Record<string, unknown>);
      return raw ? normalizeAudioSeries(raw) : null;
    } catch {
      return this.seriesList().find((s) => s.id === id) ?? null;
    }
  }

  async browse(params: AudioBrowseParams = {}): Promise<AudioBrowseResponse> {
    const res = await firstValueFrom(
      this.api.get<Record<string, unknown>>('/api/audio/browse', {
        language: params.language,
        category: params.category,
        channelId: params.channelId,
        sort: params.sort,
        cursor: params.cursor,
        limit: params.limit,
      }),
    );
    const payload = this.unwrapPayload(res);
    const series = this.normalizeSeriesArray(payload['series']);
    const tracks = Array.isArray(payload['tracks'])
      ? this.normalizeTrackArray(payload['tracks'])
      : undefined;
    return {
      series,
      tracks,
      nextCursor:
        typeof payload['nextCursor'] === 'string' || payload['nextCursor'] === null
          ? (payload['nextCursor'] as string | null)
          : null,
      total: typeof payload['total'] === 'number' ? payload['total'] : series.length,
    };
  }

  async search(params: AudioSearchParams): Promise<AudioSearchResponse> {
    const query = params.q.trim();
    if (!query) {
      return {
        query: '',
        series: [],
        tracks: [],
        collections: [],
        total: 0,
      };
    }

    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>('/api/audio/search', {
          q: query,
          language: params.language,
          category: params.category,
          channelId: params.channelId,
          limit: params.limit,
          offset: params.offset,
        }),
      );
      const payload = this.unwrapPayload(res);
      const series = this.normalizeSeriesArray(payload['series']);
      const tracks = this.normalizeTrackArray(payload['tracks']);
      const collections = Array.isArray(payload['collections'])
        ? (payload['collections'] as AudioEditorialCollection[])
        : [];
      return {
        query,
        series,
        tracks,
        collections,
        total:
          typeof payload['total'] === 'number'
            ? payload['total']
            : series.length + tracks.length,
      };
    } catch {
      const needle = query.toLowerCase();
      const series = this.seriesList().filter(
        (s) =>
          s.title.toLowerCase().includes(needle) ||
          s.description.toLowerCase().includes(needle) ||
          s.category.toLowerCase().includes(needle),
      );
      const tracks = this.seriesList()
        .flatMap((s) => s.tracks)
        .filter(
          (t) =>
            t.title.toLowerCase().includes(needle) ||
            t.seriesTitle.toLowerCase().includes(needle),
        );
      return {
        query,
        series,
        tracks,
        collections: [],
        total: series.length + tracks.length,
      };
    }
  }

  async fetchTrack(id: string): Promise<AudioTrack | null> {
    if (!id) return null;
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(`/api/audio/tracks/${encodeURIComponent(id)}`),
      );
      const payload = this.unwrapPayload(res);
      return payload['id'] ? normalizeAudioTrack(payload) : null;
    } catch {
      for (const series of this.seriesList()) {
        const found = series.tracks.find((t) => t.id === id);
        if (found) return found;
      }
      return null;
    }
  }

  async fetchChannelAudio(
    channelId: string,
  ): Promise<{ series: AudioSeries[]; tracks: AudioTrack[] }> {
    if (!channelId) return { series: [], tracks: [] };
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(
          `/api/audio/channels/${encodeURIComponent(channelId)}`,
        ),
      );
      const payload = this.unwrapPayload(res);
      return {
        series: this.normalizeSeriesArray(payload['series']),
        tracks: this.normalizeTrackArray(payload['tracks']),
      };
    } catch {
      const series = this.seriesList().filter((s) => s.channelId === channelId);
      const tracks = series.flatMap((s) => s.tracks);
      return { series, tracks };
    }
  }

  async fetchCollection(id: string): Promise<AudioEditorialCollection | null> {
    if (!id) return null;
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(
          `/api/audio/collections/${encodeURIComponent(id)}`,
        ),
      );
      const payload = this.unwrapPayload(res);
      if (!payload['id']) return null;
      return this.normalizeCollection(payload);
    } catch {
      return this.collections().find((c) => c.id === id || c.slug === id) ?? null;
    }
  }

  async findTrackByYoutubeId(videoId: string): Promise<AudioTrack | null> {
    if (!videoId) return null;
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(
          `/api/audio/track-by-youtube/${encodeURIComponent(videoId)}`,
        ),
      );
      const payload = this.unwrapPayload(res);
      if (!payload || !payload['id']) return null;
      return normalizeAudioTrack(payload);
    } catch {
      return null;
    }
  }

  clearStreamCache(trackId?: string): void {
    if (trackId) {
      this.streamCache.delete(trackId);
    } else {
      this.streamCache.clear();
    }
  }

  async resolveStreamUrl(
    trackOrId: AudioTrack | string,
    optionsOrDirectUrl?: { forceRefresh?: boolean; directUrl?: string; audioUrl?: string } | string,
    audioUrlArg?: string,
    forceRefreshArg = false,
  ): Promise<AudioStreamResolution> {
    const isTrackObj = typeof trackOrId !== 'string';
    const trackId = isTrackObj ? trackOrId.id : trackOrId;
    const directUrl = isTrackObj
      ? trackOrId.streamUrl
      : typeof optionsOrDirectUrl === 'string'
        ? optionsOrDirectUrl
        : optionsOrDirectUrl?.directUrl;
    const audioUrl = isTrackObj
      ? trackOrId.audioUrl
      : typeof optionsOrDirectUrl === 'string'
        ? audioUrlArg
        : optionsOrDirectUrl?.audioUrl;
    const forceRefresh = isTrackObj
      ? Boolean(typeof optionsOrDirectUrl === 'object' && optionsOrDirectUrl?.forceRefresh)
      : typeof optionsOrDirectUrl === 'object'
        ? Boolean(optionsOrDirectUrl?.forceRefresh)
        : forceRefreshArg;

    const needsBackendResolution =
      forceRefresh ||
      isAudioComUrl(audioUrl) ||
      isAudioComUrl(directUrl) ||
      !directUrl ||
      isStreamUrlExpired(directUrl);

    if (!needsBackendResolution && directUrl && directUrl.startsWith('http')) {
      const primary = this.upgradeHttps(directUrl);
      const fallbacks: string[] = [];
      if (
        audioUrl &&
        audioUrl.startsWith('http') &&
        !isAudioComUrl(audioUrl) &&
        this.upgradeHttps(audioUrl) !== primary
      ) {
        fallbacks.push(this.upgradeHttps(audioUrl));
      }
      return {
        trackId,
        streamUrl: primary,
        fallbackUrls: fallbacks,
        source: 'direct',
      };
    }

    const cacheKey = trackId || audioUrl || '';
    if (!forceRefresh && cacheKey) {
      const cached = this.streamCache.get(cacheKey);
      if (cached && !isStreamUrlExpired(cached.streamUrl, cached.expiresAt)) {
        return cached;
      }
    }

    const resolverId = this.resolveBackendStreamId(trackId, audioUrl, directUrl);
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(
          `/api/audio/stream/${encodeURIComponent(resolverId)}`,
        ),
      );
      const payload = this.unwrapPayload(res);
      const resolvedUrl =
        typeof payload['streamUrl'] === 'string'
          ? payload['streamUrl']
          : typeof payload['url'] === 'string'
            ? payload['url']
            : '';
      if (resolvedUrl) {
        const primary = this.upgradeHttps(resolvedUrl);
        const rawFallbacks = Array.isArray(payload['fallbackUrls'])
          ? payload['fallbackUrls'].filter((u): u is string => typeof u === 'string' && !!u)
          : [];
        const fallbackUrls = Array.from(
          new Set(rawFallbacks.map((u) => this.upgradeHttps(u))),
        ).filter((u) => u !== primary);

        const resolution: AudioStreamResolution = {
          trackId,
          streamUrl: primary,
          fallbackUrls,
          expiresAt: typeof payload['expiresAt'] === 'number' ? payload['expiresAt'] : undefined,
          mimeType: typeof payload['mimeType'] === 'string' ? payload['mimeType'] : undefined,
          source: typeof payload['source'] === 'string' ? payload['source'] : 'audio.com',
        };
        if (cacheKey) {
          this.streamCache.set(cacheKey, resolution);
        }
        return resolution;
      }
    } catch {
      // Fall through to redirect/direct fallback
    }

    if (directUrl && directUrl.startsWith('http') && !isAudioComUrl(directUrl)) {
      return {
        trackId,
        streamUrl: this.upgradeHttps(directUrl),
        fallbackUrls: [],
        source: 'direct-fallback',
      };
    }

    return {
      trackId,
      streamUrl: this.api.streamUrl(`/api/audio/stream/${encodeURIComponent(resolverId)}`),
      fallbackUrls: [],
      source: 'redirect-fallback',
    };
  }

  private resolveBackendStreamId(
    trackId: string,
    audioUrl?: string,
    directUrl?: string,
  ): string {
    if (trackId) return trackId;
    const candidate = audioUrl || directUrl || '';
    if (isAudioComUrl(candidate)) {
      const audioId = candidate
        .split('audio.com/')
        .pop()!
        .split('?')[0]
        .replace(/[^0-9]/g, '');
      if (audioId) return audioId;
    }
    return trackId;
  }

  private upgradeHttps(url: string): string {
    if (
      typeof window !== 'undefined' &&
      window.location?.protocol === 'https:' &&
      url.startsWith('http://')
    ) {
      return `https://${url.slice('http://'.length)}`;
    }
    return url;
  }

  private unwrapPayload(res: unknown): Record<string, unknown> {
    if (!res || typeof res !== 'object') return {};
    const obj = res as Record<string, unknown>;
    if (obj['data'] && typeof obj['data'] === 'object' && !Array.isArray(obj['data'])) {
      return obj['data'] as Record<string, unknown>;
    }
    return obj;
  }

  private normalizeCatalogResponse(raw: unknown): AudioCatalog {
    const inner = this.unwrapPayload(raw);
    const series = this.normalizeSeriesArray(inner['series']);
    const featured = Array.isArray(inner['featured'])
      ? this.normalizeSeriesArray(inner['featured'])
      : undefined;
    const collections = Array.isArray(inner['collections'])
      ? (inner['collections'] as Array<Record<string, unknown>>)
          .filter((c) => Boolean(c && typeof c === 'object'))
          .map((c) => this.normalizeCollection(c))
      : [];
    return {
      series,
      featured,
      collections,
      categories: Array.isArray(inner['categories'])
        ? inner['categories'].map(String)
        : undefined,
      languages: Array.isArray(inner['languages'])
        ? inner['languages'].map(String)
        : undefined,
      totalSeries:
        typeof inner['totalSeries'] === 'number' ? inner['totalSeries'] : series.length,
      totalTracks:
        typeof inner['totalTracks'] === 'number' ? inner['totalTracks'] : undefined,
    };
  }

  private normalizeSeriesArray(raw: unknown): AudioSeries[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => normalizeAudioSeries(s));
  }

  private normalizeTrackArray(raw: unknown): AudioTrack[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => normalizeAudioTrack(t));
  }

  private normalizeCollection(raw: Record<string, unknown>): AudioEditorialCollection {
    return {
      id: String(raw['id'] ?? ''),
      slug: typeof raw['slug'] === 'string' ? raw['slug'] : undefined,
      title: String(raw['title'] ?? ''),
      subtitle: typeof raw['subtitle'] === 'string' ? raw['subtitle'] : undefined,
      description: typeof raw['description'] === 'string' ? raw['description'] : undefined,
      coverUrl: typeof raw['coverUrl'] === 'string' ? raw['coverUrl'] : undefined,
      language: typeof raw['language'] === 'string' ? raw['language'] : undefined,
      seriesIds: Array.isArray(raw['seriesIds']) ? raw['seriesIds'].map(String) : undefined,
      trackIds: Array.isArray(raw['trackIds']) ? raw['trackIds'].map(String) : undefined,
      series: Array.isArray(raw['series']) ? this.normalizeSeriesArray(raw['series']) : undefined,
      tracks: Array.isArray(raw['tracks']) ? this.normalizeTrackArray(raw['tracks']) : undefined,
      itemCount: typeof raw['itemCount'] === 'number' ? raw['itemCount'] : undefined,
    };
  }
}

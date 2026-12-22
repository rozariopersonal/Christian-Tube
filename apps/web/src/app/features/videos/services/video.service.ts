import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { ChannelService } from '../../channels/services/channel.service';
import { Video, normalizeVideo } from '../models/video.model';

@Injectable({ providedIn: 'root' })
export class VideoService {
  private readonly api = inject(ApiService);
  private readonly channelService = inject(ChannelService);

  readonly videos = signal<Video[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly hasMore = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly shorts = signal<Video[]>([]);
  readonly shortsLoading = signal<boolean>(false);
  readonly shortsHasMore = signal<boolean>(true);
  readonly shortsError = signal<string | null>(null);
  readonly inProgressVideos = signal<Video[]>([]);
  readonly inProgressLoading = signal(false);
  readonly inProgressLookupFailed = signal(false);
  private inProgressKey: string | null = null;
  private inProgressGeneration = 0;
  private inProgressFetchedAt = 0;

  private offset = 0;
  private shortsOffset = 0;
  private videosGen = 0;
  private hasRequestedVideos = false;
  private lastVideosFetchedAt = 0;
  private shortsGen = 0;
  private lastShortsChannelKey: string | null = null;
  private readonly limit = 24;
  private readonly shortsLimit = 30;
  private activeChannelId: string | null = null;
  private activeChannelIds: string[] = [];
  private activeGroupIds: string[] = [];
  private activeCategory: string | null = null;
  private subscribedIds: string[] = [];
  private onlySubscribed = false;

  setFilter(opts: {
    channelId?: string | null;
    channelIds?: string[];
    groupIds?: string[];
    category?: string | null;
    subscribedIds?: string[];
    onlySubscribed?: boolean;
  }): void {
    const previousFilter = this.videoFilterKey();
    if (opts.channelIds !== undefined) {
      this.activeChannelIds = opts.channelIds.filter(Boolean);
      this.activeChannelId = null;
    } else {
      this.activeChannelId = opts.channelId ?? null;
      this.activeChannelIds = this.activeChannelId ? [this.activeChannelId] : [];
    }
    if (opts.groupIds !== undefined) {
      this.activeGroupIds = opts.groupIds;
    }
    this.activeCategory =
      opts.category && opts.category !== 'All' ? opts.category : null;
    if (opts.subscribedIds !== undefined) {
      this.subscribedIds = opts.subscribedIds;
    }
    this.onlySubscribed = Boolean(opts.onlySubscribed);
    if (!this.hasRequestedVideos || previousFilter !== this.videoFilterKey()) {
      void this.fetchVideos(true);
    }
  }

  // Watch status is applied locally and does not change the server query.
  private videoFilterKey(): string {
    const channels = [...this.activeChannelIds].sort();
    const groups = [...this.activeGroupIds].sort();
    const subscribed = this.onlySubscribed && !channels.length && !groups.length
      ? [...this.subscribedIds].sort()
      : null;
    return JSON.stringify([channels, groups, this.activeCategory, subscribed]);
  }

  async loadInProgressVideos(ids: string[], force = false): Promise<void> {
    const unique = [...new Set(ids.filter(Boolean))];
    const key = JSON.stringify(unique);
    if (!force && key === this.inProgressKey &&
        (this.inProgressLoading() || Date.now() - this.inProgressFetchedAt < 60_000 ||
          this.inProgressLookupFailed())) return;
    const generation = ++this.inProgressGeneration;
    this.inProgressKey = key;
    this.inProgressLookupFailed.set(false);
    this.inProgressLoading.set(unique.length > 0);
    this.inProgressVideos.set([]);
    try {
      const batches: string[][] = [];
      for (let i = 0; i < unique.length; i += 100) batches.push(unique.slice(i, i + 100));
      const results = await Promise.all(batches.map((videoIds) =>
        firstValueFrom(this.api.post<unknown>('/api/videos/lookup', { videoIds }))));
      if (generation !== this.inProgressGeneration) return;
      this.inProgressVideos.set(results.flatMap((result) =>
        this.extractList(result).map((item) => normalizeVideo(item))));
      this.inProgressFetchedAt = Date.now();
    } catch {
      if (generation === this.inProgressGeneration) this.inProgressLookupFailed.set(true);
    } finally {
      if (generation === this.inProgressGeneration) this.inProgressLoading.set(false);
    }
  }

  ensureVideosFresh(): void {
    if (!this.isLoading() && this.hasRequestedVideos &&
        Date.now() - this.lastVideosFetchedAt >= 60_000) {
      void this.fetchVideos(true);
    }
  }

  async fetchVideos(refresh = false): Promise<void> {
    if (this.isLoading() && !refresh) return;
    if (refresh) {
      this.offset = 0;
      this.hasMore.set(true);
    }
    if (!this.hasMore()) return;

    const reqGen = ++this.videosGen;
    this.hasRequestedVideos = true;
    this.isLoading.set(true);
    this.error.set(null);

    try {
      const params: Record<string, string | number | undefined> = {
        offset: this.offset,
        limit: this.limit,
        type: 'VIDEO',
      };
      const effectiveChannelIds =
        this.activeChannelIds.length > 0
          ? this.activeChannelIds
          : this.activeChannelId
            ? [this.activeChannelId]
            : [];
      const hasChannelFilter = effectiveChannelIds.length > 0;
      const hasGroupFilter = this.activeGroupIds.length > 0;
      if (hasChannelFilter || hasGroupFilter) {
        if (effectiveChannelIds.length === 1 && !hasGroupFilter) {
          params['channelId'] = effectiveChannelIds[0];
        } else if (hasChannelFilter) {
          params['channelIds'] = effectiveChannelIds.join(',');
        }
        if (hasGroupFilter) {
          params['groupIds'] = this.activeGroupIds.join(',');
        }
      } else if (this.onlySubscribed) {
        params['channelIds'] =
          this.subscribedIds.length > 0
            ? this.subscribedIds.join(',')
            : '__none__';
        params['includeGroups'] = 'true';
      }
      if (this.activeCategory) {
        params['category'] = this.activeCategory;
      }

      const res = await firstValueFrom(
        this.api.get<unknown>('/api/videos', params),
      );
      if (reqGen !== this.videosGen) return;
      const list = this.extractList(res).map((item) => normalizeVideo(item));
      if (refresh) {
        this.videos.set(list);
      } else {
        const existingIds = new Set(this.videos().map((v) => v.id));
        this.videos.set([
          ...this.videos(),
          ...list.filter((v) => !existingIds.has(v.id)),
        ]);
      }
      this.offset += list.length;
      this.hasMore.set(list.length >= this.limit);
      if (refresh || !this.lastVideosFetchedAt) this.lastVideosFetchedAt = Date.now();
    } catch (err) {
      if (reqGen !== this.videosGen) return;
      if (refresh) this.hasRequestedVideos = false;
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load videos',
      );
    } finally {
      if (reqGen === this.videosGen) {
        this.isLoading.set(false);
      }
    }
  }

  async fetchVideoById(id: string): Promise<Video | null> {
    const cached = this.videos().find((v) => v.id === id);
    try {
      const res = await firstValueFrom(
        this.api.get<Record<string, unknown>>(`/api/videos/${id}`),
      );
      return normalizeVideo(res);
    } catch {
      return cached ?? null;
    }
  }

  searchVideos(
    query: string,
    opts?: {
      type?: 'VIDEO' | 'SHORT' | 'ALL';
      sort?: 'relevance' | 'latest' | 'popular';
      limit?: number;
      offset?: number;
      signal?: AbortSignal;
    },
  ): Promise<Video[]> {
    const q = query.trim();
    if (!q) return Promise.resolve([]);
    const signal = opts?.signal;
    if (signal?.aborted) {
      return Promise.reject(
        signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Aborted', 'AbortError'),
      );
    }
    const obs$ = this.api.get<unknown>('/api/search', {
      q,
      type: opts?.type ?? 'ALL',
      sort: opts?.sort ?? 'relevance',
      limit: opts?.limit ?? 24,
      offset: opts?.offset ?? 0,
    });
    if (!signal) {
      return firstValueFrom(obs$).then((res) =>
        this.extractList(res).map((item) => normalizeVideo(item)),
      );
    }
    return new Promise<Video[]>((resolve, reject) => {
      const onAbort = () => {
        sub.unsubscribe();
        reject(
          signal.reason instanceof Error
            ? signal.reason
            : new DOMException('Aborted', 'AbortError'),
        );
      };
      const sub = obs$.subscribe({
        next: (res) => {
          signal.removeEventListener('abort', onAbort);
          resolve(this.extractList(res).map((item) => normalizeVideo(item)));
        },
        error: (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      });
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async fetchChannelPosition(id: string): Promise<{ newer: number; older: number }> {
    return firstValueFrom(this.api.get<{ newer: number; older: number }>(
      `/api/videos/${encodeURIComponent(id)}/channel-position`,
    ));
  }

  async queryVideos(params: {
    channelId?: string;
    channelIds?: string[];
    category?: string;
    type?: 'VIDEO' | 'SHORT' | 'ALL';
    search?: string;
    sort?: 'latest' | 'popular' | 'oldest' | 'relevance';
    limit?: number;
    offset?: number;
    publishedBefore?: string;
    beforeId?: string;
    publishedAfter?: string;
    afterId?: string;
  }): Promise<Video[]> {
    const res = await firstValueFrom(
      this.api.get<unknown>('/api/videos', {
        channelId: params.channelId,
        channelIds: params.channelIds?.length
          ? params.channelIds.join(',')
          : undefined,
        category: params.category,
        type: params.type ?? 'VIDEO',
        search: params.search?.trim() || undefined,
        sort: params.sort ?? 'latest',
        limit: params.limit ?? 24,
        offset: params.offset ?? 0,
        publishedBefore: params.publishedBefore,
        beforeId: params.beforeId,
        publishedAfter: params.publishedAfter,
        afterId: params.afterId,
      }),
    );
    return this.extractList(res).map((item) => normalizeVideo(item));
  }

  async fetchRelatedVideos(video: Video): Promise<Video[]> {
    if (!video.channelId && !video.groupId) return [];
    const res = await firstValueFrom(
      this.api.get<unknown>('/api/videos', {
        channelId: video.channelId || undefined,
        groupId: !video.channelId ? video.groupId : undefined,
        limit: 16,
        type: 'VIDEO',
      }),
    );
    return this.extractList(res)
      .map((item) => normalizeVideo(item))
      .filter((v) => v.id !== video.id);
  }

  async fetchShorts(
    refresh = false,
    groupIds: string[] = [],
    channelIdsOverride?: string[],
  ): Promise<void> {
    const followedIds = this.channelService.subscribedIds();
    const effectiveChannelIds = channelIdsOverride ?? followedIds;
    const overrideKey = channelIdsOverride ? 'override' : 'default';
    const channelKey = `${overrideKey}::${[...effectiveChannelIds].sort().join(',')}::${[...groupIds].sort().join(',')}`;
    if (this.lastShortsChannelKey !== null && this.lastShortsChannelKey !== channelKey) {
      refresh = true;
    }

    if (this.shortsLoading() && !refresh) return;
    if (!refresh && this.shorts().length > 0 && !this.shortsHasMore()) return;
    if (refresh) {
      this.shortsOffset = 0;
      this.shortsHasMore.set(true);
    }
    if (!this.shortsHasMore()) return;

    const reqGen = ++this.shortsGen;
    this.shortsLoading.set(true);
    this.shortsError.set(null);
    try {
      const params: Record<string, string | number | undefined> = {
        type: 'SHORT',
        limit: this.shortsLimit,
        offset: this.shortsOffset,
      };
      if (groupIds.length > 0) {
        params['groupIds'] = groupIds.join(',');
      } else if (channelIdsOverride && channelIdsOverride.length > 0) {
        params['channelIds'] = channelIdsOverride.join(',');
      } else {
        if (followedIds.length > 0) {
          params['channelIds'] = followedIds.join(',');
        }
        params['includeGroups'] = 'true';
      }
      const res = await firstValueFrom(
        this.api.get<unknown>('/api/videos', params),
      );
      if (reqGen !== this.shortsGen) return;
      const list = this.extractList(res).map((item) => normalizeVideo(item));
      if (refresh || this.shortsOffset === 0) {
        this.shorts.set(list);
      } else {
        const existing = new Set(this.shorts().map((s) => s.id));
        this.shorts.set([
          ...this.shorts(),
          ...list.filter((s) => !existing.has(s.id)),
        ]);
      }
      this.lastShortsChannelKey = channelKey;
      this.shortsOffset += list.length;
      this.shortsHasMore.set(list.length >= this.shortsLimit);
    } catch (err) {
      if (reqGen !== this.shortsGen) return;
      this.shortsError.set(
        err instanceof Error ? err.message : 'Unable to load shorts',
      );
    } finally {
      if (reqGen === this.shortsGen) {
        this.shortsLoading.set(false);
      }
    }
  }

  private extractList(res: unknown): Record<string, unknown>[] {
    if (Array.isArray(res)) return res as Record<string, unknown>[];
    if (res && typeof res === 'object') {
      const obj = res as Record<string, unknown>;
      if (Array.isArray(obj['videos'])) {
        return obj['videos'] as Record<string, unknown>[];
      }
      if (Array.isArray(obj['data'])) {
        return obj['data'] as Record<string, unknown>[];
      }
    }
    return [];
  }
}

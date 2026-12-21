import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AudioSeries, AudioTrack } from '../models/audio.model';

@Injectable({ providedIn: 'root' })
export class AudioLibraryService {
  private readonly api = inject(ApiService);
  private readonly youtubeTrackCache = new Map<string, AudioTrack | null>();

  readonly seriesList = signal<AudioSeries[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async loadCatalog(force = false): Promise<void> {
    if (!force && this.seriesList().length > 0) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: AudioSeries[]; series?: AudioSeries[] } | AudioSeries[]>(
          '/api/audio/catalog',
        ),
      );
      const list = Array.isArray(res)
        ? res
        : (res?.data ?? res?.series ?? []);
      this.seriesList.set(list);
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load audio library',
      );
    } finally {
      this.loading.set(false);
    }
  }

  async fetchSeries(id: string): Promise<AudioSeries | null> {
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: AudioSeries } | AudioSeries>(
          `/api/audio/series/${id}`,
        ),
      );
      return (res as { data?: AudioSeries })?.data ?? (res as AudioSeries);
    } catch {
      return this.seriesList().find((s) => s.id === id) ?? null;
    }
  }

  async fetchSeriesPage(
    id: string,
    page = 1,
    limit = 50,
    sort: 'newest' | 'oldest' | 'az' = 'newest',
    q = '',
  ): Promise<AudioSeries | null> {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sort,
      });
      if (q.trim()) params.set('q', q.trim());
      const res = await firstValueFrom(
        this.api.get<{ data?: AudioSeries } | AudioSeries>(
          `/api/audio/series/${id}?${params.toString()}`,
        ),
      );
      return (res as { data?: AudioSeries })?.data ?? (res as AudioSeries);
    } catch {
      return this.fetchSeries(id);
    }
  }

  async searchCatalog(q: string, limit = 20): Promise<AudioSeries[]> {
    const clean = q.trim();
    if (!clean) return [];
    try {
      const params = new URLSearchParams({
        q: clean,
        limit: String(limit),
      });
      const res = await firstValueFrom(
        this.api.get<{ data?: AudioSeries[]; series?: AudioSeries[] } | AudioSeries[]>(
          `/api/audio/search?${params.toString()}`,
        ),
      );
      return Array.isArray(res) ? res : (res?.data ?? res?.series ?? []);
    } catch {
      return [];
    }
  }

  /** Look up an audio track linked to a YouTube video ID. */
  async findTrackByYoutubeId(videoId: string): Promise<AudioTrack | null> {
    const clean = videoId.trim();
    if (!clean) return null;
    if (this.youtubeTrackCache.has(clean)) {
      return this.youtubeTrackCache.get(clean) ?? null;
    }
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: AudioTrack | null } | AudioTrack | null>(
          `/api/audio/track-by-youtube/${encodeURIComponent(clean)}`,
        ),
      );
      const track =
        res && typeof res === 'object' && 'data' in res
          ? (res.data ?? null)
          : ((res as AudioTrack | null) ?? null);
      this.youtubeTrackCache.set(clean, track);
      return track;
    } catch {
      this.youtubeTrackCache.set(clean, null);
      return null;
    }
  }

  resolveStreamUrl(trackId: string, directUrl?: string, audioUrl?: string): string {
    // Override any static/expiring S3 streamUrl with our backend resolver for Audio.com tracks.
    const pageOrAudioUrl = audioUrl || directUrl || '';
    if (pageOrAudioUrl.includes('audio.com/')) {
      const audioId = pageOrAudioUrl
        .split('audio.com/')
        .pop()!
        .split('?')[0]
        .replace(/[^0-9]/g, '');
      if (audioId) {
        return this.api.streamUrl(`/api/audio/stream/${audioId}`);
      }
    }

    if (directUrl && directUrl.startsWith('http')) {
      if (
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        directUrl.startsWith('http://')
      ) {
        return `https://${directUrl.slice('http://'.length)}`;
      }
      return directUrl;
    }
    return this.api.streamUrl(`/api/audio/stream/${trackId}`);
  }
}

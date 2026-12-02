import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import {
  UnifiedMediaType,
  UnifiedPlaylist,
  UnifiedPlaylistItem,
  normalizeAudioTrack,
} from '../models/audio.model';

export interface AddUnifiedPlaylistItemInput {
  mediaType: UnifiedMediaType;
  itemId: string;
  title?: string;
  subtitle?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  position?: number;
}

@Injectable({ providedIn: 'root' })
export class UnifiedPlaylistService {
  private readonly api = inject(ApiService);
  private readonly userSync = inject(UserSyncService);

  readonly playlists = signal<UnifiedPlaylist[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async loadPlaylists(force = false): Promise<UnifiedPlaylist[]> {
    if (!force && this.playlists().length > 0) {
      return this.playlists();
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: unknown[]; playlists?: unknown[] } | unknown[]>(
          '/api/user/playlists',
        ),
      );
      const rawList = Array.isArray(res)
        ? res
        : Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.playlists)
            ? res.playlists
            : [];
      const normalized = rawList
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => this.normalizePlaylist(p));
      this.playlists.set(normalized);
      return normalized;
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Unable to load playlists');
      return this.playlists();
    } finally {
      this.loading.set(false);
    }
  }

  async getPlaylist(id: string): Promise<UnifiedPlaylist | null> {
    if (!id) return null;
    try {
      const res = await firstValueFrom(
        this.api.get<{ data?: Record<string, unknown> } | Record<string, unknown>>(
          `/api/user/playlists/${encodeURIComponent(id)}`,
        ),
      );
      const payload =
        res && typeof res === 'object' && 'data' in res && res.data && typeof res.data === 'object'
          ? (res.data as Record<string, unknown>)
          : (res as Record<string, unknown>);
      if (!payload || !payload['id']) return null;
      const playlist = this.normalizePlaylist(payload);
      this.upsertLocal(playlist);
      return playlist;
    } catch {
      return this.playlists().find((p) => p.id === id) ?? null;
    }
  }

  async createPlaylist(input: {
    title: string;
    description?: string | null;
    id?: string;
  }): Promise<UnifiedPlaylist> {
    const now = this.userSync.nowServerAligned();
    const res = await firstValueFrom(
      this.api.post<{ data?: Record<string, unknown> } | Record<string, unknown>>(
        '/api/user/playlists',
        {
          ...(input.id ? { id: input.id } : {}),
          title: input.title.trim(),
          description: input.description ?? null,
          clientUpdatedAt: now,
        },
      ),
    );
    const payload =
      res && typeof res === 'object' && 'data' in res && res.data && typeof res.data === 'object'
        ? (res.data as Record<string, unknown>)
        : (res as Record<string, unknown>);
    const created = this.normalizePlaylist({
      id: input.id ?? `pl_${now}`,
      title: input.title.trim(),
      description: input.description ?? null,
      items: [],
      updatedAt: now,
      ...payload,
    });
    this.upsertLocal(created);
    return created;
  }

  async updatePlaylist(
    id: string,
    input: { title?: string; description?: string | null },
  ): Promise<UnifiedPlaylist | null> {
    const now = this.userSync.nowServerAligned();
    const res = await firstValueFrom(
      this.api.patch<{ data?: Record<string, unknown> } | Record<string, unknown>>(
        `/api/user/playlists/${encodeURIComponent(id)}`,
        {
          ...(input.title !== undefined ? { title: input.title.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          clientUpdatedAt: now,
        },
      ),
    );
    const payload =
      res && typeof res === 'object' && 'data' in res && res.data && typeof res.data === 'object'
        ? (res.data as Record<string, unknown>)
        : (res as Record<string, unknown>);
    const existing = this.playlists().find((p) => p.id === id);
    const updated = this.normalizePlaylist({
      ...(existing ?? { id, title: input.title ?? '', items: [] }),
      ...payload,
      id,
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      updatedAt: now,
    });
    this.upsertLocal(updated);
    return updated;
  }

  async deletePlaylist(id: string): Promise<void> {
    const now = this.userSync.nowServerAligned();
    await firstValueFrom(
      this.api.delete(
        `/api/user/playlists/${encodeURIComponent(id)}?clientUpdatedAt=${now}`,
      ),
    );
    this.playlists.set(this.playlists().filter((p) => p.id !== id));
  }

  async addItem(
    playlistId: string,
    input: AddUnifiedPlaylistItemInput,
  ): Promise<UnifiedPlaylist | null> {
    const now = this.userSync.nowServerAligned();
    const body: Record<string, unknown> = {
      mediaType: input.mediaType,
      itemId: input.itemId,
      clientUpdatedAt: now,
    };
    if (input.mediaType === 'video') {
      body['videoId'] = input.itemId;
    } else {
      body['trackId'] = input.itemId;
    }
    if (typeof input.position === 'number') {
      body['position'] = input.position;
    }

    await firstValueFrom(
      this.api.post(`/api/user/playlists/${encodeURIComponent(playlistId)}/items`, body),
    );

    const existing = this.playlists().find((p) => p.id === playlistId);
    if (!existing) return null;

    const alreadyIn = existing.items.some(
      (i) => i.itemId === input.itemId && i.mediaType === input.mediaType,
    );
    if (alreadyIn) return existing;

    const newItem: UnifiedPlaylistItem = {
      id: `${input.mediaType}:${input.itemId}`,
      mediaType: input.mediaType,
      itemId: input.itemId,
      position: input.position ?? existing.items.length,
      addedAt: now,
      title: input.title,
      subtitle: input.subtitle,
      thumbnailUrl: input.thumbnailUrl,
      durationSeconds: input.durationSeconds,
    };
    const nextItems = [...existing.items, newItem].map((item, idx) => ({
      ...item,
      position: idx,
    }));
    const updated: UnifiedPlaylist = {
      ...existing,
      items: nextItems,
      itemCount: nextItems.length,
      updatedAt: now,
    };
    this.upsertLocal(updated);
    return updated;
  }

  async removeItem(
    playlistId: string,
    itemId: string,
    mediaType?: UnifiedMediaType,
  ): Promise<void> {
    const now = this.userSync.nowServerAligned();
    const mediaQuery = mediaType ? `&mediaType=${encodeURIComponent(mediaType)}` : '';
    await firstValueFrom(
      this.api.delete(
        `/api/user/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}?clientUpdatedAt=${now}${mediaQuery}`,
      ),
    );

    const existing = this.playlists().find((p) => p.id === playlistId);
    if (!existing) return;
    const nextItems = existing.items
      .filter((item) => {
        if (item.itemId !== itemId) return true;
        if (mediaType && item.mediaType !== mediaType) return true;
        return false;
      })
      .map((item, idx) => ({ ...item, position: idx }));
    this.upsertLocal({
      ...existing,
      items: nextItems,
      itemCount: nextItems.length,
      updatedAt: now,
    });
  }

  async reorderItems(
    playlistId: string,
    orderedItems: Array<{ itemId: string; mediaType: UnifiedMediaType }>,
  ): Promise<void> {
    const now = this.userSync.nowServerAligned();
    const videoIds = orderedItems
      .filter((i) => i.mediaType === 'video')
      .map((i) => i.itemId);

    await firstValueFrom(
      this.api.put(`/api/user/playlists/${encodeURIComponent(playlistId)}/items/reorder`, {
        items: orderedItems,
        videoIds,
        clientUpdatedAt: now,
      }),
    );

    const existing = this.playlists().find((p) => p.id === playlistId);
    if (!existing) return;
    const byKey = new Map(existing.items.map((i) => [`${i.mediaType}:${i.itemId}`, i]));
    const reordered: UnifiedPlaylistItem[] = [];
    for (let idx = 0; idx < orderedItems.length; idx++) {
      const ref = orderedItems[idx];
      const found = byKey.get(`${ref.mediaType}:${ref.itemId}`);
      if (found) {
        reordered.push({ ...found, position: idx });
      }
    }
    this.upsertLocal({
      ...existing,
      items: reordered,
      itemCount: reordered.length,
      updatedAt: now,
    });
  }

  private upsertLocal(playlist: UnifiedPlaylist): void {
    const rest = this.playlists().filter((p) => p.id !== playlist.id);
    this.playlists.set([playlist, ...rest]);
  }

  private normalizePlaylist(raw: Record<string, unknown>): UnifiedPlaylist {
    const items: UnifiedPlaylistItem[] = [];

    if (Array.isArray(raw['items'])) {
      raw['items'].forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const obj = entry as Record<string, unknown>;
        const mediaType: UnifiedMediaType = obj['mediaType'] === 'audio' ? 'audio' : 'video';
        const itemId = String(obj['itemId'] ?? obj['trackId'] ?? obj['videoId'] ?? obj['id'] ?? '');
        if (!itemId) return;
        const trackObj =
          obj['track'] && typeof obj['track'] === 'object'
            ? normalizeAudioTrack(obj['track'] as Record<string, unknown>)
            : undefined;
        const videoObj =
          obj['video'] && typeof obj['video'] === 'object'
            ? (obj['video'] as Record<string, unknown>)
            : undefined;
        items.push({
          id: String(obj['id'] ?? `${mediaType}:${itemId}`),
          mediaType,
          itemId,
          position: typeof obj['position'] === 'number' ? obj['position'] : idx,
          addedAt: typeof obj['addedAt'] === 'number' ? obj['addedAt'] : undefined,
          title:
            typeof obj['title'] === 'string'
              ? obj['title']
              : trackObj?.title ??
                (typeof videoObj?.['title'] === 'string' ? videoObj['title'] : undefined),
          subtitle:
            typeof obj['subtitle'] === 'string'
              ? obj['subtitle']
              : trackObj?.seriesTitle,
          thumbnailUrl:
            typeof obj['thumbnailUrl'] === 'string'
              ? obj['thumbnailUrl']
              : trackObj?.thumbnailUrl ??
                trackObj?.coverUrl ??
                (typeof videoObj?.['thumbnailUrl'] === 'string'
                  ? videoObj['thumbnailUrl']
                  : undefined),
          durationSeconds:
            typeof obj['durationSeconds'] === 'number'
              ? obj['durationSeconds']
              : trackObj?.durationSeconds,
          track: trackObj,
          video: videoObj,
        });
      });
    } else if (Array.isArray(raw['videos'])) {
      raw['videos'].forEach((v, idx) => {
        if (!v || typeof v !== 'object') return;
        const obj = v as Record<string, unknown>;
        const itemId = String(obj['id'] ?? '');
        if (!itemId) return;
        items.push({
          id: `video:${itemId}`,
          mediaType: 'video',
          itemId,
          position: idx,
          title: typeof obj['title'] === 'string' ? obj['title'] : undefined,
          thumbnailUrl: typeof obj['thumbnailUrl'] === 'string' ? obj['thumbnailUrl'] : undefined,
          video: obj,
        });
      });
    }

    return {
      id: String(raw['id'] ?? ''),
      title: String(raw['title'] ?? ''),
      description:
        typeof raw['description'] === 'string' || raw['description'] === null
          ? (raw['description'] as string | null)
          : null,
      coverUrl:
        typeof raw['coverUrl'] === 'string' || raw['coverUrl'] === null
          ? (raw['coverUrl'] as string | null)
          : null,
      itemCount: typeof raw['itemCount'] === 'number' ? raw['itemCount'] : items.length,
      items,
      createdAt: typeof raw['createdAt'] === 'number' ? raw['createdAt'] : undefined,
      updatedAt: typeof raw['updatedAt'] === 'number' ? raw['updatedAt'] : Date.now(),
    };
  }
}

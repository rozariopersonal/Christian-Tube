import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { Video, normalizeVideo } from '../../videos/models/video.model';

export interface VideoGroup {
  id: string;
  name: string;
  description?: string;
  iconName?: string;
  iconColor?: string;
  coverUrl?: string;
  isActive: boolean;
  sortOrder: number;
  videoCount: number;
  shortCount: number;
  songCount: number;
  totalCount: number;
}

export interface YoutubeSearchResult {
  id: string;
  title: string;
  channelName: string;
  channelId?: string;
  thumbnail: string;
  duration?: string;
  isShort: boolean;
  mediaKindHint?: string;
  url?: string;
}

export interface VideoRequestItem {
  id: string;
  youtubeUrl: string;
  videoId?: string;
  title?: string;
  mediaKind: string;
  groupId?: string;
  suggestedGroupName?: string;
  note?: string;
  status: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class CuratedVideosService {
  private readonly api = inject(ApiService);

  readonly publicGroups = signal<VideoGroup[]>([]);

  async fetchPublicGroups(force = false): Promise<VideoGroup[]> {
    if (!force && this.publicGroups().length > 0) return this.publicGroups();
    const res = await firstValueFrom(
      this.api.get<VideoGroup[]>('/api/video-groups'),
    );
    const list = Array.isArray(res) ? res : [];
    this.publicGroups.set(list);
    return list;
  }

  async fetchAdminGroups(): Promise<VideoGroup[]> {
    const res = await firstValueFrom(
      this.api.get<VideoGroup[]>('/api/video-groups/admin/all'),
    );
    return Array.isArray(res) ? res : [];
  }

  async createGroup(body: {
    name: string;
    description?: string;
    iconName?: string;
    iconColor?: string;
  }): Promise<VideoGroup> {
    const created = await firstValueFrom(
      this.api.post<VideoGroup>('/api/video-groups', body),
    );
    await this.fetchPublicGroups(true);
    return created;
  }

  async updateGroup(
    id: string,
    body: Partial<{
      name: string;
      description: string;
      iconName: string;
      iconColor: string;
      isActive: boolean;
    }>,
  ): Promise<VideoGroup> {
    const updated = await firstValueFrom(
      this.api.patch<VideoGroup>(`/api/video-groups/${id}`, body),
    );
    await this.fetchPublicGroups(true);
    return updated;
  }

  async deleteGroup(id: string): Promise<void> {
    await firstValueFrom(this.api.delete<void>(`/api/video-groups/${id}`));
    await this.fetchPublicGroups(true);
  }

  async searchYoutube(query: string, limit = 15): Promise<YoutubeSearchResult[]> {
    const q = query.trim();
    if (!q) return [];
    const res = await firstValueFrom(
      this.api.get<YoutubeSearchResult[] | { results?: YoutubeSearchResult[] }>(
        '/api/videos/search-youtube',
        { q, limit },
      ),
    );
    return Array.isArray(res) ? res : (res?.results ?? []);
  }

  async fetchCuratedVideos(opts?: {
    groupId?: string;
    mediaKind?: string;
    q?: string;
  }): Promise<Video[]> {
    const res = await firstValueFrom(
      this.api.get<unknown>('/api/videos/curated', {
        limit: 50,
        offset: 0,
        groupId: opts?.groupId || undefined,
        mediaKind: opts?.mediaKind || undefined,
        q: opts?.q || undefined,
      }),
    );
    const list = Array.isArray(res)
      ? res
      : ((res as { videos?: unknown[] })?.videos ?? []);
    return list.map((v) => normalizeVideo(v as Record<string, unknown>));
  }

  async addCuratedVideo(body: {
    urlOrId: string;
    mediaKind: string;
    groupId?: string;
    category?: string;
    titleOverride?: string;
  }): Promise<Video> {
    const res = await firstValueFrom(
      this.api.post<Record<string, unknown>>('/api/videos/curated', {
        ...body,
        syncAudio: true,
      }),
    );
    return normalizeVideo(res);
  }

  async updateCuratedVideo(
    id: string,
    body: {
      mediaKind?: string;
      groupId?: string | null;
      titleOverride?: string;
    },
  ): Promise<Video> {
    const res = await firstValueFrom(
      this.api.patch<Record<string, unknown>>(`/api/videos/curated/${id}`, body),
    );
    return normalizeVideo(res);
  }

  async deleteCuratedVideo(id: string): Promise<void> {
    await firstValueFrom(this.api.delete<void>(`/api/videos/curated/${id}`));
  }

  async submitVideoRequest(body: {
    youtubeUrl: string;
    mediaKind: string;
    groupId?: string;
    suggestedGroupName?: string;
    note?: string;
  }): Promise<VideoRequestItem> {
    return firstValueFrom(
      this.api.post<VideoRequestItem>('/api/videos/request', body),
    );
  }

  async fetchVideoRequests(status = 'ALL'): Promise<VideoRequestItem[]> {
    const res = await firstValueFrom(
      this.api.get<VideoRequestItem[]>('/api/videos/requests', { status }),
    );
    return Array.isArray(res) ? res : [];
  }

  async approveVideoRequest(id: string): Promise<void> {
    await firstValueFrom(
      this.api.post<void>(`/api/videos/requests/${id}/approve`, {}),
    );
  }

  async rejectVideoRequest(id: string): Promise<void> {
    await firstValueFrom(
      this.api.post<void>(`/api/videos/requests/${id}/reject`, {}),
    );
  }
}

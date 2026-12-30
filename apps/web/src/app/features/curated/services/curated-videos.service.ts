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
  isShort?: boolean;
  videoType?: string;
  mediaKindHint?: string;
  url?: string;
  isExisting?: boolean;
  existingMediaKind?: string | null;
  existingGroupId?: string | null;
  existingGroupName?: string | null;
  existingChannelName?: string | null;
  isPending?: boolean;
  pendingKind?: string | null;
  isChannelSynced?: boolean;
}

export interface VideoRequestItem {
  id: string;
  videoUrl: string;
  youtubeVideoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
  duration?: string;
  requestedKind: string;
  requestedGroupName?: string;
  requestedGroupIcon?: string;
  notes?: string;
  status: string;
  submittedBy?: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class CuratedVideosService {
  private readonly api = inject(ApiService);

  readonly publicGroups = signal<VideoGroup[]>([]);

  async fetchPublicGroups(force = false): Promise<VideoGroup[]> {
    if (!force && this.publicGroups().length > 0) return this.publicGroups();
    try {
      const res = await firstValueFrom(
        this.api.get<VideoGroup[]>('/api/video-groups'),
      );
      const list = Array.isArray(res) ? res : [];
      this.publicGroups.set(list);
      return list;
    } catch {
      return [];
    }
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
    ungrouped?: boolean;
    mediaKind?: string;
    q?: string;
  }): Promise<Video[]> {
    const isUngrouped = opts?.ungrouped || opts?.groupId === 'UNGROUPED';
    const res = await firstValueFrom(
      this.api.get<unknown>('/api/videos/curated', {
        groupId: !isUngrouped && opts?.groupId ? opts.groupId : undefined,
        ungrouped: isUngrouped ? 'true' : undefined,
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
    videoUrlOrId?: string;
    urlOrId?: string;
    mediaKind: string;
    groupId?: string;
    newGroupName?: string;
    newGroupIconName?: string;
    newGroupIconColor?: string;
    titleOverride?: string;
  }): Promise<Video> {
    const videoUrlOrId = (body.videoUrlOrId ?? body.urlOrId ?? '').trim();
    const payload: Record<string, unknown> = {
      videoUrlOrId,
      mediaKind: body.mediaKind,
    };
    if (body.groupId) payload['groupId'] = body.groupId;
    if (body.newGroupName?.trim()) payload['newGroupName'] = body.newGroupName.trim();
    if (body.newGroupIconName) payload['newGroupIconName'] = body.newGroupIconName;
    if (body.newGroupIconColor) payload['newGroupIconColor'] = body.newGroupIconColor;
    if (body.titleOverride?.trim()) payload['titleOverride'] = body.titleOverride.trim();

    const res = await firstValueFrom(
      this.api.post<Record<string, unknown>>('/api/videos/curated', payload),
    );
    const rawVideo = (res['video'] as Record<string, unknown> | undefined) ?? res;
    return normalizeVideo(rawVideo);
  }

  async updateCuratedVideo(
    id: string,
    body: {
      mediaKind?: string;
      groupId?: string | null;
      newGroupName?: string;
      newGroupIconName?: string;
      newGroupIconColor?: string;
      titleOverride?: string;
    },
  ): Promise<Video> {
    const res = await firstValueFrom(
      this.api.patch<Record<string, unknown>>(`/api/videos/curated/${id}`, body),
    );
    const rawVideo = (res['video'] as Record<string, unknown> | undefined) ?? res;
    return normalizeVideo(rawVideo);
  }

  async deleteCuratedVideo(id: string): Promise<void> {
    await firstValueFrom(this.api.delete<void>(`/api/videos/curated/${id}`));
  }

  async submitVideoRequest(body: {
    videoUrl?: string;
    youtubeUrl?: string;
    youtubeVideoId?: string;
    title?: string;
    thumbnail?: string;
    channelName?: string;
    duration?: string;
    requestedKind?: string;
    mediaKind?: string;
    groupId?: string;
    requestedGroupName?: string;
    suggestedGroupName?: string;
    requestedGroupIcon?: string;
    notes?: string;
    note?: string;
  }): Promise<VideoRequestItem> {
    const videoUrl = (body.videoUrl ?? body.youtubeUrl ?? '').trim();
    const payload: Record<string, unknown> = {
      videoUrl,
      requestedKind: body.requestedKind ?? body.mediaKind ?? 'VIDEO',
    };
    if (body.youtubeVideoId) payload['youtubeVideoId'] = body.youtubeVideoId;
    if (body.title) payload['title'] = body.title;
    if (body.thumbnail) payload['thumbnail'] = body.thumbnail;
    if (body.channelName) payload['channelName'] = body.channelName;
    if (body.duration) payload['duration'] = body.duration;
    if (body.groupId) payload['groupId'] = body.groupId;
    const reqGroupName = (body.requestedGroupName ?? body.suggestedGroupName ?? '').trim();
    if (reqGroupName) payload['requestedGroupName'] = reqGroupName;
    if (body.requestedGroupIcon) payload['requestedGroupIcon'] = body.requestedGroupIcon;
    const notes = (body.notes ?? body.note ?? '').trim();
    if (notes) payload['notes'] = notes;

    const res = await firstValueFrom(
      this.api.post<VideoRequestItem | { request?: VideoRequestItem }>('/api/videos/request', payload),
    );
    return (res as { request?: VideoRequestItem })?.request ?? (res as VideoRequestItem);
  }

  async fetchVideoRequests(status = 'ALL'): Promise<VideoRequestItem[]> {
    const res = await firstValueFrom(
      this.api.get<VideoRequestItem[]>('/api/videos/requests', { status }),
    );
    return Array.isArray(res) ? res : [];
  }

  async approveVideoRequest(
    id: string,
    opts?: {
      mediaKind?: string;
      groupId?: string;
      newGroupName?: string;
      newGroupIconName?: string;
      newGroupIconColor?: string;
    },
  ): Promise<void> {
    await firstValueFrom(
      this.api.post<void>(`/api/videos/requests/${id}/approve`, opts ?? {}),
    );
  }

  async rejectVideoRequest(id: string, reason?: string): Promise<void> {
    await firstValueFrom(
      this.api.post<void>(
        `/api/videos/requests/${id}/reject`,
        reason?.trim() ? { reason: reason.trim() } : {},
      ),
    );
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddPlaylistItemDto,
  CreatePlaylistDto,
  ReorderPlaylistItemsDto,
  UpdatePlaylistDto,
} from './dto/playlist.dto';

export interface PlaylistVideoDto {
  id: string;
  type: string;
  title: string;
  description?: string;
  thumbnailUrl: string;
  channelId: string;
  channelTitle: string;
  channelAvatarUrl?: string;
  subscriberCount?: string;
  viewCount: number;
  publishedAt: string;
  duration: string;
  streamUrl?: string;
  sourceVideoId?: string;
  clipStartTime?: number;
  clipEndTime?: number;
  cropOffsetX?: number;
  isLive: boolean;
}

export interface PlaylistAudioTrackDto {
  id: string;
  seriesId: string;
  title: string;
  sequence: number;
  durationSeconds: number;
  audioUrl: string;
  streamUrl?: string;
  fallbackUrl?: string;
  coverUrl?: string;
  thumbnailUrl?: string;
  youtubeVideoId?: string;
  publishedAt?: string;
  contentKind: string;
  teachingSubtype?: string;
  languages: string[];
  topics: string[];
  seriesTitle?: string;
  downloadAllowed: boolean;
  seekable: boolean;
}

export interface PlaylistItemDto {
  id: string;
  mediaType: 'video' | 'audio';
  videoId: string | null;
  audioTrackId: string | null;
  position: number;
  addedAt?: string;
  video: PlaylistVideoDto | null;
  audioTrack: PlaylistAudioTrackDto | null;
}

export interface PlaylistDto {
  id: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  videoCount: number;
  itemCount: number;
  videos: PlaylistVideoDto[];
  items: PlaylistItemDto[];
  createdAt: string;
  updatedAt: string;
  clientUpdatedAt: number;
}

export interface PlaylistsSyncSlice {
  playlists: PlaylistDto[];
  playlistTombstones: Record<string, number>;
}

const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_FUTURE_SKEW_MS = 60_000;

@Injectable()
export class UserPlaylistsService {
  constructor(private readonly prisma: PrismaService) {}

  private clampTimestampMs(raw?: number | string | Date | null): number {
    const now = Date.now();
    const maxAllowed = now + MAX_FUTURE_SKEW_MS;
    if (raw === undefined || raw === null) return now;

    let parsed: number;
    if (raw instanceof Date) {
      parsed = raw.getTime();
    } else if (typeof raw === 'number') {
      parsed = raw;
    } else {
      const str = String(raw).trim();
      parsed = /^\d+$/.test(str) ? Number(str) : Date.parse(str);
    }

    if (!Number.isFinite(parsed) || parsed <= 0) return now;
    return Math.min(parsed, maxAllowed);
  }

  private normalizeTitle(raw: unknown): string {
    if (typeof raw !== 'string') {
      throw new BadRequestException('Playlist title is required');
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      throw new BadRequestException('Playlist title cannot be empty');
    }
    if (trimmed.length > MAX_TITLE_LENGTH) {
      throw new BadRequestException(
        `Playlist title must be at most ${MAX_TITLE_LENGTH} characters`,
      );
    }
    return trimmed;
  }

  private normalizeDescription(raw: unknown): string | null | undefined {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    if (typeof raw !== 'string') {
      throw new BadRequestException('Playlist description must be a string');
    }
    const trimmed = raw.trim();
    if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
      throw new BadRequestException(
        `Playlist description must be at most ${MAX_DESCRIPTION_LENGTH} characters`,
      );
    }
    return trimmed.length === 0 ? null : trimmed;
  }

  private async ensureUser(data: { id: string; email?: string | null }) {
    const cleanEmail = (data.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      const existing = await this.prisma.user.findUnique({ where: { id: data.id } });
      if (existing) {
        return this.prisma.user.update({
          where: { id: data.id },
          data: { lastLoginAt: new Date() },
        });
      }
      throw new BadRequestException('Valid email is required to create user');
    }

    try {
      return await this.prisma.user.upsert({
        where: { id: data.id },
        update: {
          email: cleanEmail,
          lastLoginAt: new Date(),
        },
        create: {
          id: data.id,
          email: cleanEmail,
          displayName: 'User',
          role: 'USER',
          isBlocked: false,
          lastLoginAt: new Date(),
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const existing = await this.prisma.user.findUnique({ where: { id: data.id } });
        if (existing) {
          return this.prisma.user.update({
            where: { id: data.id },
            data: { lastLoginAt: new Date() },
          });
        }
      }
      throw err;
    }
  }

  private serializeVideo(video: any): PlaylistVideoDto {
    const publishedAt =
      video.publishedAt instanceof Date
        ? video.publishedAt.toISOString()
        : video.publishedAt ?? new Date(0).toISOString();

    return {
      id: String(video.id ?? ''),
      type: String(video.type ?? 'VIDEO'),
      title: video.title ?? '',
      description: video.description ?? undefined,
      thumbnailUrl: video.thumbnailUrl ?? video.thumbnail ?? '',
      channelId: video.channelId ?? '',
      channelTitle:
        video.channelTitle ??
        video.channelName ??
        video.channel?.name ??
        'Channel',
      channelAvatarUrl:
        video.channelAvatarUrl ??
        video.channelThumbnail ??
        video.channel?.thumbnail ??
        undefined,
      subscriberCount:
        video.subscriberCount ?? video.channelSubscriberCount ?? undefined,
      viewCount: Number(video.viewCount ?? 0),
      publishedAt,
      duration: video.duration ?? '0:00',
      streamUrl: video.streamUrl ?? video.stream_url ?? undefined,
      sourceVideoId: video.sourceVideoId ?? undefined,
      clipStartTime: video.clipStartTime ?? undefined,
      clipEndTime: video.clipEndTime ?? undefined,
      cropOffsetX: video.cropOffsetX ?? undefined,
      isLive: Boolean(video.isLive ?? video.is_live ?? false),
    };
  }

  private serializeAudioTrack(track: any): PlaylistAudioTrackDto {
    const publishedAt =
      track.publishedAt instanceof Date
        ? track.publishedAt.toISOString()
        : track.publishedAt ?? undefined;
    const coverUrl =
      track.ifCoverUrl ??
      track.thumbnailUrl ??
      track.series?.coverUrl ??
      track.coverUrl ??
      undefined;
    const thumbnailUrl =
      track.thumbnailUrl ??
      track.ifCoverUrl ??
      track.series?.coverUrl ??
      undefined;

    return {
      id: String(track.id ?? ''),
      seriesId: String(track.seriesId ?? track.series?.id ?? ''),
      title: track.title ?? '',
      sequence: Number(track.sequence ?? 0),
      durationSeconds: Number(track.durationSeconds ?? 0),
      audioUrl: track.audioUrl ?? '',
      streamUrl: track.streamUrl ?? undefined,
      fallbackUrl: track.fallbackUrl ?? undefined,
      coverUrl,
      thumbnailUrl,
      youtubeVideoId: track.youtubeVideoId ?? undefined,
      publishedAt,
      contentKind: String(track.contentKind ?? 'other'),
      teachingSubtype: track.teachingSubtype ?? undefined,
      languages: Array.isArray(track.languages) ? track.languages : [],
      topics: Array.isArray(track.topics) ? track.topics : [],
      seriesTitle: track.series?.title ?? track.seriesTitle ?? undefined,
      downloadAllowed: track.downloadAllowed !== false,
      seekable: track.seekable !== false,
    };
  }

  private async hydrateVideoMap(
    videoIds: string[],
    existingVideoMap?: Map<string, any>,
  ): Promise<Map<string, any>> {
    const videoMap = existingVideoMap ? new Map(existingVideoMap) : new Map<string, any>();
    const missingIds = Array.from(new Set(videoIds)).filter(
      (id) => Boolean(id) && !videoMap.has(id),
    );

    if (missingIds.length > 0 && (this.prisma as any).video?.findMany) {
      const rows = await (this.prisma as any).video.findMany({
        where: { id: { in: missingIds } },
        include: { channel: { select: { id: true, name: true, thumbnail: true } } },
      });
      for (const v of rows || []) {
        videoMap.set(v.id, v);
      }
    }

    return videoMap;
  }

  private async hydrateAudioTrackMap(
    audioTrackIds: string[],
    existingAudioTrackMap?: Map<string, any>,
  ): Promise<Map<string, any>> {
    const audioTrackMap = existingAudioTrackMap
      ? new Map(existingAudioTrackMap)
      : new Map<string, any>();
    const missingIds = Array.from(new Set(audioTrackIds)).filter(
      (id) => Boolean(id) && !audioTrackMap.has(id),
    );

    if (missingIds.length > 0 && (this.prisma as any).audioTrack?.findMany) {
      const rows = await (this.prisma as any).audioTrack.findMany({
        where: { id: { in: missingIds } },
        include: {
          series: { select: { id: true, title: true, coverUrl: true } },
        },
      });
      for (const t of rows || []) {
        audioTrackMap.set(t.id, t);
      }
    }

    return audioTrackMap;
  }

  private collectMediaIds(rows: any[]): { videoIds: string[]; audioTrackIds: string[] } {
    const videoIds: string[] = [];
    const audioTrackIds: string[] = [];
    for (const row of rows || []) {
      for (const item of row.items || []) {
        if (item.videoId) videoIds.push(item.videoId);
        if (item.audioTrackId) audioTrackIds.push(item.audioTrackId);
      }
    }
    return { videoIds, audioTrackIds };
  }

  private toPlaylistDto(
    row: any,
    videoMap: Map<string, any>,
    audioTrackMap: Map<string, any> = new Map(),
  ): PlaylistDto {
    const sortedItems = [...(row.items || [])].sort(
      (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
    );

    const videos: PlaylistVideoDto[] = [];
    const items: PlaylistItemDto[] = [];
    let thumbnailUrl: string | null = null;

    for (const item of sortedItems) {
      const mediaType: 'video' | 'audio' =
        item.mediaType === 'audio' || (Boolean(item.audioTrackId) && !item.videoId)
          ? 'audio'
          : 'video';
      const addedAt =
        item.addedAt instanceof Date
          ? item.addedAt.toISOString()
          : item.addedAt
            ? String(item.addedAt)
            : undefined;

      if (mediaType === 'audio') {
        const rawTrack = item.audioTrackId
          ? audioTrackMap.get(item.audioTrackId)
          : undefined;
        if (rawTrack) {
          const audioTrack = this.serializeAudioTrack(rawTrack);
          items.push({
            id: String(item.id ?? item.audioTrackId),
            mediaType: 'audio',
            videoId: null,
            audioTrackId: String(item.audioTrackId),
            position: item.position ?? items.length,
            ...(addedAt ? { addedAt } : {}),
            video: null,
            audioTrack,
          });
          if (!thumbnailUrl) {
            thumbnailUrl = audioTrack.coverUrl || audioTrack.thumbnailUrl || null;
          }
        }
      } else {
        const rawVideo = item.videoId ? videoMap.get(item.videoId) : undefined;
        if (rawVideo) {
          const video = this.serializeVideo(rawVideo);
          videos.push(video);
          items.push({
            id: String(item.id ?? item.videoId),
            mediaType: 'video',
            videoId: String(item.videoId),
            audioTrackId: null,
            position: item.position ?? items.length,
            ...(addedAt ? { addedAt } : {}),
            video,
            audioTrack: null,
          });
          if (!thumbnailUrl && video.thumbnailUrl) {
            thumbnailUrl = video.thumbnailUrl;
          }
        }
      }
    }

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? null,
      thumbnailUrl,
      videoCount: videos.length,
      itemCount: items.length,
      videos,
      items,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
      updatedAt:
        row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : String(row.updatedAt),
      clientUpdatedAt: new Date(row.clientUpdatedAt).getTime(),
    };
  }

  private async hydrateAndToDto(
    row: any,
    existingVideoMap?: Map<string, any>,
    existingAudioTrackMap?: Map<string, any>,
  ): Promise<PlaylistDto> {
    const { videoIds, audioTrackIds } = this.collectMediaIds([row]);
    const [videoMap, audioTrackMap] = await Promise.all([
      this.hydrateVideoMap(videoIds, existingVideoMap),
      this.hydrateAudioTrackMap(audioTrackIds, existingAudioTrackMap),
    ]);
    return this.toPlaylistDto(row, videoMap, audioTrackMap);
  }

  private async runInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction((tx: any) => fn(tx));
    }
    return fn(this.prisma);
  }

  async listPlaylists(userId: string): Promise<PlaylistDto[]> {
    const rows = await (this.prisma as any).userPlaylist.findMany({
      where: { userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    });

    const { videoIds, audioTrackIds } = this.collectMediaIds(rows || []);
    const [videoMap, audioTrackMap] = await Promise.all([
      this.hydrateVideoMap(videoIds),
      this.hydrateAudioTrackMap(audioTrackIds),
    ]);
    return (rows || []).map((row: any) =>
      this.toPlaylistDto(row, videoMap, audioTrackMap),
    );
  }

  async getPlaylist(userId: string, playlistId: string): Promise<PlaylistDto> {
    const row = await (this.prisma as any).userPlaylist.findFirst({
      where: { id: playlistId, userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    if (!row) {
      throw new NotFoundException('Playlist not found');
    }

    return this.hydrateAndToDto(row);
  }

  async createPlaylist(
    user: { userId: string; email?: string | null },
    dto: CreatePlaylistDto,
  ): Promise<PlaylistDto> {
    const title = this.normalizeTitle(dto.title);
    const description = this.normalizeDescription(dto.description) ?? null;
    await this.ensureUser({ id: user.userId, email: user.email });

    const clientTs = new Date(this.clampTimestampMs(dto.clientUpdatedAt));
    const clientId = dto.id?.trim() || undefined;

    if (clientId) {
      const existing = await (this.prisma as any).userPlaylist.findUnique({
        where: { id: clientId },
        include: { items: { orderBy: { position: 'asc' } } },
      });

      if (existing) {
        if (existing.userId !== user.userId) {
          throw new ForbiddenException('Playlist belongs to another user');
        }

        const existingTsMs = new Date(existing.clientUpdatedAt).getTime();
        let resolved = existing;
        if (clientTs.getTime() >= existingTsMs) {
          resolved = await (this.prisma as any).userPlaylist.update({
            where: { id: clientId },
            data: {
              title,
              description,
              isDeleted: false,
              clientUpdatedAt: clientTs,
            },
            include: { items: { orderBy: { position: 'asc' } } },
          });
        }

        return this.hydrateAndToDto(resolved);
      }
    }

    try {
      const created = await (this.prisma as any).userPlaylist.create({
        data: {
          ...(clientId ? { id: clientId } : {}),
          userId: user.userId,
          title,
          description,
          isDeleted: false,
          clientUpdatedAt: clientTs,
        },
        include: { items: { orderBy: { position: 'asc' } } },
      });

      return this.toPlaylistDto(created, new Map(), new Map());
    } catch (err: any) {
      if (err?.code === 'P2002' && clientId) {
        const existing = await (this.prisma as any).userPlaylist.findUnique({
          where: { id: clientId },
          include: { items: { orderBy: { position: 'asc' } } },
        });
        if (existing) {
          if (existing.userId !== user.userId) {
            throw new ForbiddenException('Playlist belongs to another user');
          }
          return this.hydrateAndToDto(existing);
        }
      }
      throw err;
    }
  }

  async updatePlaylist(
    userId: string,
    playlistId: string,
    dto: UpdatePlaylistDto,
  ): Promise<PlaylistDto> {
    const existing = await (this.prisma as any).userPlaylist.findFirst({
      where: { id: playlistId, userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    if (!existing) {
      throw new NotFoundException('Playlist not found');
    }

    const nextTitle =
      dto.title !== undefined ? this.normalizeTitle(dto.title) : undefined;
    const nextDescription =
      dto.description !== undefined
        ? this.normalizeDescription(dto.description)
        : undefined;

    const incomingTsMs = this.clampTimestampMs(dto.clientUpdatedAt);
    const existingTsMs = new Date(existing.clientUpdatedAt).getTime();

    let resolved = existing;
    if (incomingTsMs >= existingTsMs) {
      resolved = await (this.prisma as any).userPlaylist.update({
        where: { id: playlistId },
        data: {
          ...(nextTitle !== undefined ? { title: nextTitle } : {}),
          ...(nextDescription !== undefined ? { description: nextDescription } : {}),
          clientUpdatedAt: new Date(incomingTsMs),
        },
        include: { items: { orderBy: { position: 'asc' } } },
      });
    }

    return this.hydrateAndToDto(resolved);
  }

  async deletePlaylist(
    userId: string,
    playlistId: string,
    clientUpdatedAt?: number | string,
  ): Promise<{ status: 'deleted'; id: string }> {
    const existing = await (this.prisma as any).userPlaylist.findUnique({
      where: { id: playlistId },
    });

    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Playlist not found');
    }

    const incomingTsMs = this.clampTimestampMs(clientUpdatedAt);
    const existingTsMs = new Date(existing.clientUpdatedAt).getTime();

    if (!existing.isDeleted && incomingTsMs >= existingTsMs) {
      await (this.prisma as any).userPlaylist.update({
        where: { id: playlistId },
        data: {
          isDeleted: true,
          clientUpdatedAt: new Date(incomingTsMs),
        },
      });
    }

    return { status: 'deleted', id: playlistId };
  }

  async addItem(
    userId: string,
    playlistId: string,
    dto: AddPlaylistItemDto,
  ): Promise<PlaylistDto> {
    const videoId = (dto.videoId || '').trim();
    const audioTrackId = (dto.audioTrackId || '').trim();

    if (
      dto.mediaType !== undefined &&
      dto.mediaType !== 'video' &&
      dto.mediaType !== 'audio'
    ) {
      throw new BadRequestException('mediaType must be "video" or "audio"');
    }
    if (videoId && audioTrackId) {
      throw new BadRequestException(
        'Provide either videoId or audioTrackId, not both',
      );
    }

    const mediaType: 'video' | 'audio' =
      dto.mediaType ?? (audioTrackId ? 'audio' : 'video');

    if (mediaType === 'audio') {
      if (!audioTrackId) {
        throw new BadRequestException('audioTrackId is required for audio items');
      }
      if (videoId) {
        throw new BadRequestException('videoId cannot be provided for audio items');
      }
    } else {
      if (!videoId) {
        throw new BadRequestException('videoId is required');
      }
      if (audioTrackId) {
        throw new BadRequestException(
          'audioTrackId cannot be provided for video items',
        );
      }
    }

    const existing = await (this.prisma as any).userPlaylist.findFirst({
      where: { id: playlistId, userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    if (!existing) {
      throw new NotFoundException('Playlist not found');
    }

    const currentItems: any[] = existing.items || [];
    const alreadyExists =
      mediaType === 'audio'
        ? currentItems.some((item) => item.audioTrackId === audioTrackId)
        : currentItems.some((item) => item.videoId === videoId);
    if (alreadyExists) {
      return this.hydrateAndToDto(existing);
    }

    const insertPos =
      dto.position !== undefined
        ? Math.min(Math.max(0, dto.position), currentItems.length)
        : currentItems.length;
    const nowTs = new Date(this.clampTimestampMs(dto.clientUpdatedAt));

    let updated: any;
    try {
      updated = await this.runInTx(async (tx) => {
        if (insertPos < currentItems.length) {
          await tx.userPlaylistItem.updateMany({
            where: { playlistId, position: { gte: insertPos } },
            data: { position: { increment: 1 } },
          });
        }

        const createData =
          mediaType === 'audio'
            ? {
                playlistId,
                mediaType: 'audio',
                audioTrackId,
                position: insertPos,
              }
            : {
                playlistId,
                videoId,
                position: insertPos,
              };

        await tx.userPlaylistItem.create({ data: createData });

        return tx.userPlaylist.update({
          where: { id: playlistId },
          data: {
            clientUpdatedAt: nowTs,
            updatedAt: new Date(),
          },
          include: { items: { orderBy: { position: 'asc' } } },
        });
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return this.getPlaylist(userId, playlistId);
      }
      throw err;
    }

    return this.hydrateAndToDto(updated);
  }

  async removeItem(
    userId: string,
    playlistId: string,
    itemIdOrMediaId: string,
  ): Promise<PlaylistDto> {
    const existing = await (this.prisma as any).userPlaylist.findFirst({
      where: { id: playlistId, userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    if (!existing) {
      throw new NotFoundException('Playlist not found');
    }

    const target = (itemIdOrMediaId || '').trim();
    const currentItems: any[] = existing.items || [];
    const matchedItem = currentItems.find(
      (item) =>
        item.id === target ||
        item.videoId === target ||
        item.audioTrackId === target,
    );
    if (!matchedItem) {
      return this.hydrateAndToDto(existing);
    }

    const remaining = currentItems.filter((item) => item !== matchedItem);
    const now = new Date();

    const deleteWhere =
      matchedItem.id === target
        ? { playlistId, id: target }
        : matchedItem.audioTrackId === target
          ? { playlistId, audioTrackId: target }
          : { playlistId, videoId: target };

    const updated = await this.runInTx(async (tx) => {
      await tx.userPlaylistItem.deleteMany({
        where: deleteWhere,
      });

      for (let i = 0; i < remaining.length; i++) {
        if (remaining[i].position !== i) {
          await tx.userPlaylistItem.update({
            where: { id: remaining[i].id },
            data: { position: i },
          });
        }
      }

      return tx.userPlaylist.update({
        where: { id: playlistId },
        data: {
          clientUpdatedAt: now,
          updatedAt: now,
        },
        include: { items: { orderBy: { position: 'asc' } } },
      });
    });

    return this.hydrateAndToDto(updated);
  }

  async reorderItems(
    userId: string,
    playlistId: string,
    dto: ReorderPlaylistItemsDto,
  ): Promise<PlaylistDto> {
    const existing = await (this.prisma as any).userPlaylist.findFirst({
      where: { id: playlistId, userId, isDeleted: false },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    if (!existing) {
      throw new NotFoundException('Playlist not found');
    }

    const currentItems: any[] = existing.items || [];
    const byKey = new Map<string, any>();
    for (const item of currentItems) {
      if (item.id) byKey.set(item.id, item);
      if (item.videoId) byKey.set(item.videoId, item);
      if (item.audioTrackId) byKey.set(item.audioTrackId, item);
    }

    const seen = new Set<any>();
    const ordered: any[] = [];
    const requestedIds = dto.itemIds ?? dto.videoIds ?? [];

    for (const key of requestedIds) {
      const item = byKey.get(key);
      if (item && !seen.has(item)) {
        seen.add(item);
        ordered.push(item);
      }
    }

    for (const item of currentItems) {
      if (!seen.has(item)) {
        seen.add(item);
        ordered.push(item);
      }
    }

    const nowTs = new Date(this.clampTimestampMs(dto.clientUpdatedAt));

    const updated = await this.runInTx(async (tx) => {
      for (let i = 0; i < ordered.length; i++) {
        if (ordered[i].position !== i) {
          await tx.userPlaylistItem.update({
            where: { id: ordered[i].id },
            data: { position: i },
          });
        }
      }

      return tx.userPlaylist.update({
        where: { id: playlistId },
        data: {
          clientUpdatedAt: nowTs,
          updatedAt: new Date(),
        },
        include: { items: { orderBy: { position: 'asc' } } },
      });
    });

    return this.hydrateAndToDto(updated);
  }

  async getPlaylistsSyncSlice(
    userId: string,
    existingVideoMap?: Map<string, any>,
    existingAudioTrackMap?: Map<string, any>,
  ): Promise<PlaylistsSyncSlice> {
    const playlistModel = (this.prisma as any).userPlaylist;
    if (!playlistModel?.findMany) {
      return { playlists: [], playlistTombstones: {} };
    }

    const rows = await playlistModel.findMany({
      where: { userId },
      include: { items: { orderBy: { position: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    });

    const activeRows: any[] = [];
    const playlistTombstones: Record<string, number> = {};

    for (const row of rows || []) {
      if (row.isDeleted) {
        playlistTombstones[row.id] = new Date(row.clientUpdatedAt).getTime();
        continue;
      }
      activeRows.push(row);
    }

    const { videoIds, audioTrackIds } = this.collectMediaIds(activeRows);
    const [videoMap, audioTrackMap] = await Promise.all([
      this.hydrateVideoMap(videoIds, existingVideoMap),
      this.hydrateAudioTrackMap(audioTrackIds, existingAudioTrackMap),
    ]);
    const playlists = activeRows.map((row) =>
      this.toPlaylistDto(row, videoMap, audioTrackMap),
    );

    return { playlists, playlistTombstones };
  }
}

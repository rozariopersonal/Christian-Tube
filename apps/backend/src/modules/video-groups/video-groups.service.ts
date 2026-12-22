import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import {
  ALLOWED_GROUP_COLORS,
  ALLOWED_GROUP_ICONS,
  CreateVideoGroupDto,
  UpdateVideoGroupDto,
} from './dto/video-group.dto';

export function slugifyGroupName(name: string): string {
  const base = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `group-${Date.now()}`;
}

@Injectable()
export class VideoGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  private normalizeIconName(raw?: string): string {
    if (raw && (ALLOWED_GROUP_ICONS as readonly string[]).includes(raw)) {
      return raw;
    }
    return 'folder';
  }

  private normalizeIconColor(raw?: string): string {
    if (raw && (ALLOWED_GROUP_COLORS as readonly string[]).includes(raw)) {
      return raw;
    }
    return 'accent';
  }

  private async invalidateCaches() {
    await this.cache?.invalidate('groups', 'videos', 'video-search', 'audio');
  }

  private async attachCounts(groups: any[]) {
    if (groups.length === 0) return [];
    const groupIds = groups.map((g) => g.id);
    const counts = await this.prisma.video.groupBy({
      by: ['groupId', 'mediaKind'],
      where: { groupId: { in: groupIds } },
      _count: { _all: true },
    });

    const countMap = new Map<
      string,
      { videoCount: number; shortCount: number; songCount: number; totalCount: number }
    >();
    for (const gid of groupIds) {
      countMap.set(gid, { videoCount: 0, shortCount: 0, songCount: 0, totalCount: 0 });
    }
    for (const row of counts) {
      if (!row.groupId) continue;
      const entry = countMap.get(row.groupId);
      if (!entry) continue;
      const c = row._count._all;
      if (row.mediaKind === 'SHORT') entry.shortCount += c;
      else if (row.mediaKind === 'SONG') entry.songCount += c;
      else entry.videoCount += c;
      entry.totalCount += c;
    }

    return groups.map((g) => ({
      ...g,
      ...(countMap.get(g.id) ?? {
        videoCount: 0,
        shortCount: 0,
        songCount: 0,
        totalCount: 0,
      }),
    }));
  }

  async findAllPublic() {
    const load = async () => {
      const groups = await this.prisma.videoGroup.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      });
      return this.attachCounts(groups);
    };
    if (this.cache) {
      return this.cache.getOrSet('groups', 'public', 3600, load);
    }
    return load();
  }

  async findAllAdmin() {
    const groups = await this.prisma.videoGroup.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return this.attachCounts(groups);
  }

  async createOrFindByName(dto: CreateVideoGroupDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Group name is required');
    const slug = slugifyGroupName(name);
    const existing = await this.prisma.videoGroup.findFirst({
      where: {
        OR: [{ slug }, { name: { equals: name, mode: 'insensitive' } }],
      },
    });
    if (existing) {
      throw new ConflictException(`Group "${existing.name}" already exists`);
    }

    const created = await this.prisma.videoGroup.create({
      data: {
        name,
        slug,
        description: dto.description?.trim() || null,
        coverUrl: dto.coverUrl?.trim() || null,
        iconName: this.normalizeIconName(dto.iconName),
        iconColor: this.normalizeIconColor(dto.iconColor),
        isActive: true,
      },
    });
    await this.invalidateCaches();
    return {
      ...created,
      videoCount: 0,
      shortCount: 0,
      songCount: 0,
      totalCount: 0,
    };
  }

  async updateGroup(id: string, dto: UpdateVideoGroupDto) {
    const existing = await this.prisma.videoGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Group ${id} not found`);

    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    if (!nextName) throw new BadRequestException('Group name cannot be empty');

    const updated = await this.prisma.videoGroup.update({
      where: { id },
      data: {
        name: nextName,
        description:
          dto.description !== undefined ? dto.description.trim() || null : existing.description,
        coverUrl: dto.coverUrl !== undefined ? dto.coverUrl.trim() || null : existing.coverUrl,
        iconName:
          dto.iconName !== undefined ? this.normalizeIconName(dto.iconName) : existing.iconName,
        iconColor:
          dto.iconColor !== undefined
            ? this.normalizeIconColor(dto.iconColor)
            : existing.iconColor,
        isActive: dto.isActive !== undefined ? dto.isActive : existing.isActive,
      },
    });

    if (nextName !== existing.name) {
      await this.prisma.audioSeries.updateMany({
        where: { groupId: id },
        data: { title: nextName },
      });
    }

    if (nextName !== existing.name || updated.iconName !== existing.iconName ||
        updated.iconColor !== existing.iconColor || updated.isActive !== existing.isActive) {
      await this.cache?.invalidate('audio-catalog');
    }

    await this.invalidateCaches();
    const [enriched] = await this.attachCounts([updated]);
    return enriched;
  }

  async deleteGroup(id: string) {
    const existing = await this.prisma.videoGroup.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Group ${id} not found`);

    const groupVideos = await this.prisma.video.findMany({
      where: { groupId: id },
      select: { id: true, mediaKind: true, audioUrl: true },
    });

    const ytVideoIds = groupVideos
      .filter((v) => v.mediaKind === 'VIDEO' && v.audioUrl)
      .map((v) => v.id);
    const songVideoIds = groupVideos
      .filter((v) => v.mediaKind === 'SONG' && v.audioUrl)
      .map((v) => v.id);

    const removedAudioCount = await this.prisma.$transaction(async (tx) => {
      await tx.video.updateMany({
        where: { groupId: id },
        data: { groupId: null, updatedAt: new Date() },
      });

      if (ytVideoIds.length > 0) {
        await tx.audioSeries.upsert({
          where: { id: 'grp-yt-curated' },
          create: {
            id: 'grp-yt-curated',
            title: 'Curated Videos',
            description: 'Curated standalone videos',
            speaker: 'Curated Collection',
            category: 'YouTube',
            language: '',
            trackCount: 0,
          },
          update: {},
        });
        await tx.audioTrack.updateMany({
          where: { youtubeVideoId: { in: ytVideoIds } },
          data: { seriesId: 'grp-yt-curated' },
        });
      }

      if (songVideoIds.length > 0) {
        await tx.audioSeries.upsert({
          where: { id: 'grp-song-curated' },
          create: {
            id: 'grp-song-curated',
            title: 'Curated Songs',
            description: 'Curated worship songs',
            speaker: 'Curated Collection',
            category: 'Songs',
            language: '',
            trackCount: 0,
          },
          update: {},
        });
        await tx.audioTrack.updateMany({
          where: { youtubeVideoId: { in: songVideoIds } },
          data: { seriesId: 'grp-song-curated' },
        });
      }

      const removedAudio = await tx.audioSeries.deleteMany({ where: { groupId: id } });
      await tx.videoGroup.delete({ where: { id } });

      for (const sid of ['grp-yt-curated', 'grp-song-curated']) {
        const tracksCount = await tx.audioTrack.count({ where: { seriesId: sid } });
        if (tracksCount > 0) {
          const latest = await tx.audioTrack.findFirst({
            where: { seriesId: sid },
            orderBy: { publishedAt: 'desc' },
            select: { publishedAt: true },
          });
          await tx.audioSeries.update({
            where: { id: sid },
            data: {
              trackCount: tracksCount,
              latestPublishedAt: latest?.publishedAt ?? null,
            },
          });
        }
      }
      return removedAudio.count;
    });

    if (removedAudioCount) await this.cache?.invalidate('audio-catalog');
    await this.invalidateCaches();
    return { status: 'deleted', id, rehomedVideos: groupVideos.length };
  }
}

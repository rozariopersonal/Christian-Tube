import { NotFoundException } from '@nestjs/common';
import { VideoGroupsService } from './video-groups.service';

describe('VideoGroupsService', () => {
  function makeService() {
    const prisma = {
      videoGroup: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      video: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      audioSeries: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        delete: jest.fn(),
      },
      audioTrack: {
        updateMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: any) => Promise<any>) => fn(prisma)),
    };
    const cache = {
      getOrSet: jest.fn((_ns: string, _k: string, _ttl: number, fn: () => Promise<any>) => fn()),
      invalidate: jest.fn().mockResolvedValue(undefined),
    };
    const service = new VideoGroupsService(prisma as any, cache as any);
    return { service, prisma, cache };
  }

  it('lists public active groups with per-kind video counts', async () => {
    const { service, prisma } = makeService();
    prisma.videoGroup.findMany.mockResolvedValue([
      { id: 'g1', name: 'Testimony', isActive: true, sortOrder: 0 },
    ]);
    prisma.video.groupBy.mockResolvedValue([
      { groupId: 'g1', mediaKind: 'VIDEO', _count: { _all: 3 } },
      { groupId: 'g1', mediaKind: 'SHORT', _count: { _all: 2 } },
      { groupId: 'g1', mediaKind: 'SONG', _count: { _all: 1 } },
    ]);

    const res = await service.findAllPublic();
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      id: 'g1',
      videoCount: 3,
      shortCount: 2,
      songCount: 1,
      totalCount: 6,
    });
  });

  it('invalidates the audio catalogue for visibility changes but not description edits', async () => {
    const { service, prisma, cache } = makeService();
    const group = { id: 'g1', name: 'Group', iconName: 'folder', iconColor: 'accent', isActive: true };
    prisma.videoGroup.findUnique.mockResolvedValue(group);
    prisma.videoGroup.update.mockResolvedValue(group);
    await service.updateGroup('g1', { description: 'New description' });
    expect(cache.invalidate).not.toHaveBeenCalledWith('audio-catalog');
    cache.invalidate.mockClear();
    prisma.videoGroup.update.mockResolvedValue({ ...group, isActive: false });
    await service.updateGroup('g1', { isActive: false });
    expect(cache.invalidate).toHaveBeenCalledWith('audio-catalog');
  });

  it('creates, updates, and deletes a group while re-homing audio tracks', async () => {
    const { service, prisma, cache } = makeService();
    prisma.videoGroup.findFirst.mockResolvedValue(null);
    prisma.videoGroup.create.mockResolvedValue({
      id: 'g2',
      name: 'Fellowship',
      iconName: 'church',
      iconColor: 'accent',
    });
    const created = await service.createOrFindByName({
      name: 'Fellowship',
      iconName: 'church',
      iconColor: 'accent',
    });
    expect(created.id).toBe('g2');
    expect(cache.invalidate).toHaveBeenCalledWith('groups', 'videos', 'video-search', 'audio');

    prisma.videoGroup.findUnique.mockResolvedValue({ id: 'g2', name: 'Fellowship' });
    prisma.videoGroup.update.mockResolvedValue({
      id: 'g2',
      name: 'Fellowship Updated',
      iconName: 'folder',
      iconColor: 'primary',
    });
    const updated = await service.updateGroup('g2', { name: 'Fellowship Updated' });
    expect(updated.name).toBe('Fellowship Updated');
    expect(cache.invalidate).toHaveBeenCalledWith('groups', 'videos', 'video-search', 'audio');

    prisma.video.findMany.mockResolvedValue([
      { id: 'v1', mediaKind: 'VIDEO', audioUrl: 'https://audio.com/1' },
    ]);

    const delRes = await service.deleteGroup('g2');
    expect(delRes).toEqual({ status: 'deleted', id: 'g2', rehomedVideos: 1 });
    expect(prisma.audioTrack.updateMany).toHaveBeenCalledWith({
      where: { youtubeVideoId: { in: ['v1'] } },
      data: { seriesId: 'grp-yt-curated' },
    });
    expect(prisma.audioSeries.deleteMany).toHaveBeenCalledWith({
      where: { groupId: 'g2' },
    });
    expect(prisma.videoGroup.delete).toHaveBeenCalledWith({ where: { id: 'g2' } });
  });

  it('throws NotFoundException when updating or deleting missing group', async () => {
    const { service, prisma } = makeService();
    prisma.videoGroup.findUnique.mockResolvedValue(null);
    await expect(service.updateGroup('missing', { name: 'X' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.deleteGroup('missing')).rejects.toThrow(NotFoundException);
  });
});

import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SyncService } from './sync.service';

describe('video feed sync against PostgreSQL', () => {
  const db = new PrismaService();
  const channelId = 'sync-test-' + randomUUID();
  const videoId = channelId + '-video';
  const addedId = channelId + '-new';
  const invalidate = jest.fn(async () => {});
  let views = '10';
  let added = false;
  const youtube = {
    hasApiKey: () => true,
    fetchChannelMetadata: async () => null,
    fetchPlaylistItems: async () => ({
      items: [videoId, ...(added ? [addedId] : [])].map((id) => ({ contentDetails: { videoId: id } })),
    }),
    verifyVideosVisibility: async (ids: string[]) => new Map(ids.map((id) => [id, {
      status: 'eligible',
      item: { snippet: { title: 'Teaching ' + id, description: 'Description', channelTitle: 'Test',
        publishedAt: '2025-01-01T00:00:00Z' },
      contentDetails: { duration: 'PT10M' }, statistics: { viewCount: views } },
    }])),
    parseIsoDuration: () => '10:00',
    parseIsoDurationSeconds: () => 600,
  };
  const service = new SyncService({ get: () => undefined } as any, db, youtube as any, { invalidate } as any);

  beforeAll(async () => {
    await db.$connect();
    await db.channel.create({ data: { id: channelId, name: 'Test', category: 'General' } });
  });

  afterAll(async () => {
    await db.video.deleteMany({ where: { channelId } });
    await db.channel.deleteMany({ where: { id: channelId } });
    await db.$disconnect();
  });

  it('keeps unchanged rows and caches intact, then publishes edits and new uploads', async () => {
    await service.syncChannel(channelId, undefined, true);
    const first = await db.video.findUniqueOrThrow({ where: { id: videoId } });
    invalidate.mockClear();
    await service.syncChannel(channelId, undefined, true);
    expect((await db.video.findUniqueOrThrow({ where: { id: videoId } })).updatedAt).toEqual(first.updatedAt);
    expect(invalidate).not.toHaveBeenCalled();

    views = '11';
    await service.syncChannel(channelId, undefined, true);
    expect((await db.video.findUniqueOrThrow({ where: { id: videoId } })).viewCount).toBe(11);
    expect(invalidate).toHaveBeenCalledTimes(1);
    invalidate.mockClear();

    added = true;
    await service.syncChannel(channelId, undefined, true);
    expect(await db.video.findUnique({ where: { id: addedId } })).not.toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});

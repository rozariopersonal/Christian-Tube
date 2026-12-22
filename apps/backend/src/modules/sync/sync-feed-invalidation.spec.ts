import { SyncService } from './sync.service';

function makeFixture() {
  const channels = ['ch1', 'ch2'].map((id) => ({
    id, name: id, category: 'General', thumbnail: null, subscriberCount: null,
    syncStatus: 'COMPLETED', syncCursor: null, isActive: true,
  }));
  const videos = new Map<string, any>();
  const details = new Map<string, any>();
  for (const channel of channels) {
    for (let i = 0; i < 2; i++) {
      const id = channel.id + '-v' + i;
      details.set(id, {
        snippet: { title: 'Sermon ' + id, description: 'Teaching', channelTitle: channel.name,
          publishedAt: '2025-01-01T00:00:00.000Z' },
        contentDetails: { duration: 'PT10M' }, statistics: { viewCount: '42' },
      });
    }
  }
  const prisma = {
    channel: {
      findMany: jest.fn(async () => channels),
      findUnique: jest.fn(async ({ where }) => channels.find((c) => c.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }) => {
        const channel = channels.find((c) => c.id === where.id);
        if (channel) Object.assign(channel, data);
        return channel;
      }),
      upsert: jest.fn(),
    },
    video: {
      findMany: jest.fn(async ({ where }) =>
        where.id.in.map((id: string) => videos.get(id)).filter(Boolean)),
      upsert: jest.fn(async ({ where, create, update }) => {
        const values = Object.fromEntries(Object.entries(videos.has(where.id) ? update : create)
          .filter(([, value]) => value !== undefined));
        if (values.metadata) values.metadata = JSON.parse(JSON.stringify(values.metadata));
        const video = { mediaKind: 'VIDEO', curatedAt: null, groupId: null, ...videos.get(where.id), ...values };
        videos.set(where.id, video);
        return video;
      }),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
  };
  const youtube = {
    hasApiKey: jest.fn(() => true),
    fetchChannelMetadata: jest.fn(async () => null),
    fetchPlaylistItems: jest.fn(async (id: string) => ({
      items: [...details.keys()].filter((videoId) => videoId.startsWith(id + '-'))
        .map((videoId) => ({ contentDetails: { videoId } })),
    })),
    verifyVideosVisibility: jest.fn(async (ids: string[]) => new Map(ids.map((id) =>
      [id, { status: 'eligible', item: details.get(id) }]))),
    parseIsoDuration: () => '10:00',
    parseIsoDurationSeconds: () => 600,
    scrapeRssFeed: jest.fn(async () => []),
  };
  const cache = { invalidate: jest.fn(async () => {}) };
  const vector = { upsertVideos: jest.fn(async () => ({})) };
  const service = new SyncService({ get: () => undefined } as any, prisma as any, youtube as any,
    cache as any, vector as any);
  (service as any).sleep = async () => {};
  return { service, prisma, youtube, cache, vector, videos, details, channels };
}

describe('video feed sync invalidation', () => {
  it('keeps warm caches and retries vector indexing when a sweep has no changes', async () => {
    const { service, prisma, cache, vector } = makeFixture();
    await service.syncAllChannels(true);
    jest.clearAllMocks();
    await service.syncAllChannels(true);
    expect(prisma.video.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.video.upsert).not.toHaveBeenCalled();
    expect(cache.invalidate).not.toHaveBeenCalled();
    expect(vector.upsertVideos).toHaveBeenCalledTimes(2);
  });

  it('writes only changed fields and invalidates once across channels', async () => {
    const { service, prisma, cache, details } = makeFixture();
    await service.syncAllChannels(true);
    jest.clearAllMocks();
    details.get('ch1-v0').statistics.viewCount = '43';
    details.get('ch2-v0').statistics.viewCount = '44';
    await service.syncAllChannels(true);
    expect(prisma.video.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.video.upsert.mock.calls[0][0].update).toEqual({ viewCount: 43 });
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
    expect(cache.invalidate).toHaveBeenCalledWith('videos', 'channels', 'video-search');
  });

  it('publishes new videos once per page and preserves the no-op channel metadata path', async () => {
    const { service, prisma, cache, youtube } = makeFixture();
    youtube.fetchChannelMetadata.mockResolvedValue({ title: 'ch1' } as any);
    await service.syncChannel('ch1', undefined, true);
    expect(prisma.video.upsert).toHaveBeenCalledTimes(2);
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
    expect(prisma.channel.update).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ name: 'ch1' }),
    }));
    jest.clearAllMocks();
    youtube.fetchChannelMetadata.mockResolvedValue({ title: 'New channel name' } as any);
    await service.syncChannel('ch1', undefined, true);
    expect(prisma.channel.update).toHaveBeenCalledWith({
      where: { id: 'ch1' }, data: { name: 'New channel name' },
    });
    expect(cache.invalidate).toHaveBeenCalledTimes(2);
    expect(cache.invalidate).toHaveBeenCalledWith('audio-catalog');
  });

  it('flushes a metadata change if the subsequent manual sync fails', async () => {
    const { service, youtube, cache } = makeFixture();
    youtube.fetchChannelMetadata.mockResolvedValue({ title: 'Renamed' } as any);
    youtube.hasApiKey.mockReturnValue(false);
    youtube.scrapeRssFeed.mockRejectedValue(new Error('network'));
    await expect(service.syncChannel('ch1', undefined, true)).rejects.toThrow('network');
    expect(cache.invalidate).toHaveBeenCalledWith('videos', 'channels', 'video-search');
  });

  it('compares RSS and scraped pages and flushes new uploads at page boundaries', async () => {
    const { service, prisma, youtube, cache } = makeFixture();
    const video = (id: string) => ({
      videoId: id, title: 'Teaching ' + id, thumbnail: 'image', duration: '10:00',
      durationSeconds: 600, viewCount: 10, publishedAt: new Date('2025-01-01'), videoType: 'VIDEO',
    });
    const first = video('rss');
    const second = video('page');
    youtube.hasApiKey.mockReturnValue(false);
    youtube.scrapeRssFeed.mockResolvedValue([first] as any);
    (youtube as any).scrapeChannelVideosTab = async (_id: string, options: any) => {
      await options.onPage([first, second]);
      return { exhausted: true };
    };
    (youtube as any).scrapeChannelShortsTab = async () => ({ exhausted: true });
    await service.syncChannel('ch1', undefined, true);
    expect(prisma.video.upsert).toHaveBeenCalledTimes(2);
    expect(cache.invalidate).toHaveBeenCalledTimes(2);
    jest.clearAllMocks();
    await service.syncChannel('ch1', undefined, true);
    expect(prisma.video.upsert).not.toHaveBeenCalled();
    expect(cache.invalidate).not.toHaveBeenCalled();
    second.viewCount = 12;
    await service.syncChannel('ch1', undefined, true);
    expect(prisma.video.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.video.upsert.mock.calls[0][0].update).toEqual({ viewCount: 12 });
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
  });
});

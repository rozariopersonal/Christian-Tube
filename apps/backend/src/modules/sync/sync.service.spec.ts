import { SyncService } from './sync.service';

function makeSyncService(config: Record<string, any> = {}) {
  const configService = {
    get: jest.fn((key: string) => config[key]),
  };
  const prisma = {
    channel: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
    video: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({ id: 'v1' }),
      update: jest.fn().mockResolvedValue({ id: 'v1' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    shortCreation: {
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    audioTrack: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    audioSeries: {
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const youtubeService = {
    hasApiKey: jest.fn().mockReturnValue(true),
    fetchChannelMetadata: jest.fn().mockResolvedValue(null),
    fetchPlaylistItems: jest.fn(),
    verifyVideosVisibility: jest.fn(),
    fetchPublicWebSubVideo: jest.fn().mockResolvedValue(null),
    parseIsoDuration: jest.fn().mockReturnValue('1:00'),
    parseIsoDurationSeconds: jest.fn().mockReturnValue(60),
    scrapeRssFeed: jest.fn().mockResolvedValue([]),
    scrapeChannelVideosTab: jest.fn().mockResolvedValue({ videos: [] }),
    scrapeChannelStreamsTab: jest.fn().mockResolvedValue({ videos: [] }),
    scrapeChannelShortsTab: jest.fn().mockResolvedValue({ videos: [] }),
  };
  const cache = {
    invalidate: jest.fn().mockResolvedValue(undefined),
  };

  const videoPushService = {
    notifyNewVideoIfEligible: jest.fn().mockResolvedValue(undefined),
  };

  const service = new SyncService(
    configService as any,
    prisma as any,
    youtubeService as any,
    cache as any,
    undefined,
    videoPushService as any,
  );
  return { service, prisma, youtubeService, cache, configService, videoPushService };
}

describe('SyncService private video safeguards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects malformed channel IDs before a V2 sync', async () => {
    const { service, youtubeService } = makeSyncService({ productionGeneration: 'v2' });
    await expect(service.syncChannel('https://youtu.be/abcdefghijk')).rejects.toThrow('invalid YouTube channel ID');
    expect(youtubeService.fetchChannelMetadata).not.toHaveBeenCalled();
  });

  it.each(['error', 'unavailable'])('retries V2 visibility %s using a verified public video and commits it', async (status) => {
    const { service, prisma, youtubeService } = makeSyncService({ productionGeneration: 'v2' });
    const entry = { videoId: 'abcdefghijk', channelId: 'UC' + 'a'.repeat(22), title: 'Video', publishedAt: new Date() };
    const item = { snippet: { channelId: entry.channelId, title: 'Video', liveBroadcastContent: 'none' },
      contentDetails: { duration: 'PT60S' }, statistics: { viewCount: '1' } };
    prisma.channel.findUnique.mockResolvedValue({ id: entry.channelId, name: 'Channel', isActive: true });
    prisma.video.findUnique.mockResolvedValue({ id: entry.videoId, channelId: entry.channelId });
    (prisma as any).webSubPushPending = { findUnique: jest.fn().mockResolvedValue(null) };
    (prisma as any).$transaction = jest.fn(async (fn) => fn(prisma));
    youtubeService.verifyVideosVisibility.mockResolvedValue(new Map([[entry.videoId, { status }]]));
    youtubeService.fetchPublicWebSubVideo.mockResolvedValue(item as any);
    await service.processQueuedWebSubEntry(entry);
    expect(youtubeService.fetchPublicWebSubVideo).toHaveBeenCalledWith(entry.videoId, entry.channelId, entry.publishedAt);
    expect(prisma.video.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: entry.videoId } }));
  });

  it('preserves existing metadata when a public channel listing supplies partial details', async () => {
    const { service, prisma, youtubeService } = makeSyncService({ productionGeneration: 'v2' });
    const entry = { videoId: 'abcdefghijk', channelId: 'UC' + 'a'.repeat(22), title: 'Video', publishedAt: new Date() };
    const item = { partialMetadata: true, snippet: { channelId: entry.channelId, title: 'Video', liveBroadcastContent: 'none' },
      contentDetails: { duration: 'PT60S' }, statistics: {} };
    prisma.channel.findUnique.mockResolvedValue({ id: entry.channelId, name: 'Channel', isActive: true });
    prisma.video.findUnique.mockResolvedValue({ id: entry.videoId, channelId: entry.channelId });
    (prisma as any).webSubPushPending = { findUnique: jest.fn().mockResolvedValue(null) };
    (prisma as any).$transaction = jest.fn(async (fn) => fn(prisma));
    youtubeService.verifyVideosVisibility.mockResolvedValue(new Map([[entry.videoId, { status: 'error' }]]));
    youtubeService.fetchPublicWebSubVideo.mockResolvedValue(item as any);
    await service.processQueuedWebSubEntry(entry);
    const update = prisma.video.upsert.mock.calls[0][0].update;
    expect(update).toMatchObject({ description: undefined, metadata: undefined, viewCount: undefined });
  });

  it('keeps an unverified V2 event pending and leaves V1 behavior unchanged', async () => {
    const entry = { videoId: 'abcdefghijk', channelId: 'UC' + 'a'.repeat(22), title: 'Video', publishedAt: new Date() };
    for (const generation of ['v2', 'v1']) {
      const { service, prisma, youtubeService } = makeSyncService({ productionGeneration: generation });
      prisma.channel.findUnique.mockResolvedValue({ id: entry.channelId, isActive: true });
      youtubeService.verifyVideosVisibility.mockResolvedValue(new Map([[entry.videoId, { status: 'error' }]]));
      await expect(service.processQueuedWebSubEntry(entry)).rejects.toThrow('YouTube visibility');
      expect(youtubeService.fetchPublicWebSubVideo).toHaveBeenCalledTimes(generation === 'v2' ? 1 : 0);
      expect(prisma.video.upsert).not.toHaveBeenCalled();
    }
  });

  describe('syncChannel / syncViaPlaylistApi', () => {
    it('upserts eligible (public/unlisted) videos, skips unavailable/error, and deletes confirmed private', async () => {
      const { service, prisma, youtubeService } = makeSyncService();
      prisma.channel.findUnique.mockResolvedValue({
        id: 'UC123',
        name: 'Test Channel',
        category: 'Sermons',
        syncStatus: 'COMPLETED',
        syncCursor: null,
      });
      youtubeService.fetchPlaylistItems.mockResolvedValue({
        items: [
          {
            contentDetails: { videoId: 'v_pub' },
            snippet: { title: 'Public', channelTitle: 'Test Channel' },
          },
          {
            contentDetails: { videoId: 'v_unl' },
            snippet: { title: 'Unlisted', channelTitle: 'Test Channel' },
          },
          {
            contentDetails: { videoId: 'v_unavail' },
            snippet: { title: 'Private video', channelTitle: 'Test Channel' },
          },
          {
            contentDetails: { videoId: 'v_err' },
            snippet: { title: 'Cached Title', channelTitle: 'Test Channel' },
          },
          {
            contentDetails: { videoId: 'v_priv' },
            snippet: { title: 'Secret Title', channelTitle: 'Test Channel' },
          },
        ],
        nextPageToken: undefined,
      });

      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([
          [
            'v_pub',
            {
              videoId: 'v_pub',
              status: 'eligible',
              item: {
                id: 'v_pub',
                snippet: { title: 'Public', description: '', channelTitle: 'Test Channel' },
                contentDetails: { duration: 'PT5M' },
                statistics: { viewCount: '10' },
              },
            },
          ],
          [
            'v_unl',
            {
              videoId: 'v_unl',
              status: 'eligible',
              item: {
                id: 'v_unl',
                snippet: { title: 'Unlisted', description: '', channelTitle: 'Test Channel' },
                contentDetails: { duration: 'PT5M' },
                statistics: { viewCount: '5' },
              },
            },
          ],
          ['v_unavail', { videoId: 'v_unavail', status: 'unavailable' }],
          ['v_err', { videoId: 'v_err', status: 'error', errorMessage: 'quotaExceeded' }],
          ['v_priv', { videoId: 'v_priv', status: 'private' }],
        ]),
      );
      prisma.video.deleteMany.mockResolvedValue({ count: 1 });

      await service.syncChannel('UC123', 'Sermons');

      // Only v_pub and v_unl are upserted; v_unavail and v_err do NOT fall back to playlist snippet
      expect(prisma.video.upsert).toHaveBeenCalledTimes(2);
      const upsertedIds = prisma.video.upsert.mock.calls.map((c) => c[0].where.id);
      expect(upsertedIds).toEqual(['v_pub', 'v_unl']);

      // Only confirmed private (v_priv) triggers deleteMany; v_unavail and v_err are NOT deleted
      expect(prisma.video.deleteMany).toHaveBeenCalledTimes(1);
      expect(prisma.video.deleteMany).toHaveBeenCalledWith({ where: { id: 'v_priv' } });
    });

    it('preserves source channelId, channelName, channelThumbnail, and category when syncing customChannelId shorts with CT_META', async () => {
      const { service, prisma, youtubeService } = makeSyncService({
        'shorts.customChannelId': 'UC_HOST_SHORTS',
      });

      prisma.channel.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.id === 'UC_HOST_SHORTS') {
          return {
            id: 'UC_HOST_SHORTS',
            name: 'Community Shorts',
            thumbnail: 'https://img/host.jpg',
            category: 'Shorts',
            syncStatus: 'COMPLETED',
            syncCursor: null,
          };
        }
        if (where.id === 'UC_SOURCE_PASTOR') {
          return {
            id: 'UC_SOURCE_PASTOR',
            name: 'CFC Chennai',
            thumbnail: 'https://img/pastor.jpg',
            subscriberCount: '50K',
            category: 'Sermons',
            language: 'Tamil',
          };
        }
        return null;
      });

      youtubeService.fetchPlaylistItems.mockResolvedValue({
        items: [
          {
            contentDetails: { videoId: 'short_custom_1' },
            snippet: { title: 'Short Clip #Shorts', channelTitle: 'Community Shorts' },
          },
        ],
        nextPageToken: undefined,
      });

      const meta = {
        creatorUserId: 'u1',
        creatorName: 'Arul',
        creatorEmail: 'arul@example.com',
        sourceVideoId: 'src_vid_1',
        sourceChannelId: 'UC_SOURCE_PASTOR',
        startTime: 10,
        endTime: 40,
      };
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([
          [
            'short_custom_1',
            {
              videoId: 'short_custom_1',
              status: 'eligible',
              item: {
                id: 'short_custom_1',
                snippet: {
                  title: 'Short Clip #Shorts',
                  description: `Highlight\n<!-- CT_META: ${JSON.stringify(meta)} -->`,
                  channelId: 'UC_HOST_SHORTS',
                  channelTitle: 'Community Shorts',
                },
                contentDetails: { duration: 'PT30S' },
                statistics: { viewCount: '42' },
              },
            },
          ],
        ]),
      );
      youtubeService.parseIsoDuration.mockReturnValue('0:30');
      youtubeService.parseIsoDurationSeconds.mockReturnValue(30);
      prisma.video.findUnique.mockResolvedValue(null);

      await service.syncChannel('UC_HOST_SHORTS', 'Shorts');

      expect(prisma.video.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'short_custom_1' },
          update: expect.objectContaining({
            channelId: 'UC_SOURCE_PASTOR',
            channelName: 'CFC Chennai',
            channelThumbnail: 'https://img/pastor.jpg',
            category: 'Sermons',
            sourceVideoId: 'src_vid_1',
            metadata: expect.objectContaining({
              isCustomShort: true,
              hostedChannelId: 'UC_HOST_SHORTS',
              language: 'Tamil',
            }),
          }),
          create: expect.objectContaining({
            id: 'short_custom_1',
            channelId: 'UC_SOURCE_PASTOR',
            channelName: 'CFC Chennai',
            channelThumbnail: 'https://img/pastor.jpg',
            category: 'Sermons',
            sourceVideoId: 'src_vid_1',
          }),
        }),
      );
    });
  });

  describe('handleWebSubPushNotification', () => {
    const sampleXml = `
      <feed>
        <entry>
          <yt:videoId>vid_ws_1</yt:videoId>
          <yt:channelId>UC123</yt:channelId>
          <title>Confidential Private Sermon</title>
          <published>2026-11-22T10:00:00Z</published>
        </entry>
      </feed>
    `;

    it('fails closed without XML fallback when video is unavailable or API errors', async () => {
      const { service, prisma, youtubeService } = makeSyncService();
      prisma.channel.findUnique.mockResolvedValue({ id: 'UC123', name: 'Test', category: 'Sermons' });
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([['vid_ws_1', { videoId: 'vid_ws_1', status: 'unavailable' }]]),
      );

      await service.handleWebSubPushNotification(sampleXml);

      expect(prisma.video.upsert).not.toHaveBeenCalled();
      expect(prisma.video.deleteMany).not.toHaveBeenCalled();
    });

    it('removes existing record when WebSub video is confirmed private and does not log private title', async () => {
      const { service, prisma, youtubeService } = makeSyncService();
      const logSpy = jest.spyOn((service as any).logger, 'log');
      const warnSpy = jest.spyOn((service as any).logger, 'warn');
      prisma.channel.findUnique.mockResolvedValue({ id: 'UC123', name: 'Test', category: 'Sermons' });
      prisma.video.deleteMany.mockResolvedValue({ count: 1 });
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([['vid_ws_1', { videoId: 'vid_ws_1', status: 'private' }]]),
      );

      await service.handleWebSubPushNotification(sampleXml);

      expect(prisma.video.upsert).not.toHaveBeenCalled();
      expect(prisma.video.deleteMany).toHaveBeenCalledWith({ where: { id: 'vid_ws_1' } });
      const allLogs = [...logSpy.mock.calls, ...warnSpy.mock.calls].flat().join(' ');
      expect(allLogs).not.toContain('Confidential Private Sermon');
    });
  });

  describe('syncSingleVideo', () => {
    it('does not invoke scraper fallback and fails closed for unavailable or error statuses', async () => {
      const { service, prisma, youtubeService } = makeSyncService();
      prisma.video.findUnique.mockResolvedValue(null);
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([['arbitrary_id', { videoId: 'arbitrary_id', status: 'unavailable' }]]),
      );

      const res = await service.syncSingleVideo('arbitrary_id');

      expect(res).toBeNull();
      expect(prisma.video.upsert).not.toHaveBeenCalled();
      expect(prisma.shortCreation.upsert).not.toHaveBeenCalled();
      expect(youtubeService.scrapeRssFeed).not.toHaveBeenCalled();
      expect(youtubeService.scrapeChannelVideosTab).not.toHaveBeenCalled();
    });

    it('deletes existing records when confirmed private', async () => {
      const { service, prisma, youtubeService } = makeSyncService();
      prisma.video.findUnique.mockResolvedValue({ channelId: 'UC_CUSTOM' });
      prisma.video.deleteMany.mockResolvedValue({ count: 1 });
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([['priv_short', { videoId: 'priv_short', status: 'private' }]]),
      );

      const res = await service.syncSingleVideo('priv_short');

      expect(res).toBeNull();
      expect(prisma.video.upsert).not.toHaveBeenCalled();
      expect(prisma.video.deleteMany).toHaveBeenCalledWith({ where: { id: 'priv_short' } });
      expect(prisma.shortCreation.deleteMany).toHaveBeenCalledWith({
        where: { youtubeVideoId: 'priv_short' },
      });
    });

    it('uses customChannelId as expectedChannelId for Shorts OAuth and preserves source channel on upsert', async () => {
      const { service, prisma, youtubeService } = makeSyncService({
        'shorts.customChannelId': 'UC_HOST_SHORTS',
      });

      prisma.video.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.id === 'short_custom_2') {
          return {
            id: 'short_custom_2',
            channelId: 'UC_SOURCE_PASTOR',
            channelName: 'Grace Church',
            channelThumbnail: 'https://img/pastor.jpg',
            category: 'Sermons',
            sourceVideoId: 'src_vid_2',
            metadata: {
              language: 'English',
              isCustomShort: true,
              hostedChannelId: 'UC_HOST_SHORTS',
            },
          };
        }
        if (where.id === 'src_vid_2') {
          return {
            id: 'src_vid_2',
            channelId: 'UC_SOURCE_PASTOR',
            channelName: 'Grace Church',
            channelThumbnail: 'https://img/pastor.jpg',
            category: 'Sermons',
            metadata: { language: 'English' },
            channel: {
              id: 'UC_SOURCE_PASTOR',
              name: 'Grace Church',
              thumbnail: 'https://img/pastor.jpg',
              category: 'Sermons',
              language: 'English',
            },
          };
        }
        return null;
      });
      prisma.channel.findUnique.mockResolvedValue({
        id: 'UC_SOURCE_PASTOR',
        name: 'Grace Church',
        thumbnail: 'https://img/pastor.jpg',
        category: 'Sermons',
        language: 'English',
      });

      const meta = {
        creatorUserId: 'u1',
        creatorName: 'Arul',
        creatorEmail: 'arul@example.com',
        sourceVideoId: 'src_vid_2',
        sourceChannelId: 'UC_SOURCE_PASTOR',
        startTime: 5,
        endTime: 35,
      };
      youtubeService.verifyVideosVisibility.mockResolvedValue(
        new Map([
          [
            'short_custom_2',
            {
              videoId: 'short_custom_2',
              status: 'eligible',
              item: {
                id: 'short_custom_2',
                snippet: {
                  title: 'Grace Short #Shorts',
                  description: `Desc\n<!-- CT_META: ${JSON.stringify(meta)} -->`,
                  channelId: 'UC_HOST_SHORTS',
                  channelTitle: 'Community Shorts',
                },
                contentDetails: { duration: 'PT30S' },
                statistics: { viewCount: '99' },
              },
            },
          ],
        ]),
      );
      youtubeService.parseIsoDuration.mockReturnValue('0:30');
      youtubeService.parseIsoDurationSeconds.mockReturnValue(30);

      await service.syncSingleVideo('short_custom_2', true);

      expect(youtubeService.verifyVideosVisibility).toHaveBeenCalledWith(['short_custom_2'], {
        allowShortsOAuth: true,
        expectedChannelId: 'UC_HOST_SHORTS',
      });
      expect(prisma.video.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'short_custom_2' },
          update: expect.objectContaining({
            channelId: 'UC_SOURCE_PASTOR',
            channelName: 'Grace Church',
            channelThumbnail: 'https://img/pastor.jpg',
            category: 'Sermons',
            metadata: expect.objectContaining({
              isCustomShort: true,
              hostedChannelId: 'UC_HOST_SHORTS',
              language: 'English',
            }),
          }),
        }),
      );
    });
  });
});


function makeScrapedVideo(id: string) {
  return {
    videoId: id,
    title: `Video ${id}`,
    thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
    duration: '10:00',
    durationSeconds: 600,
    viewCount: 100,
    publishedAt: new Date('2015-01-01T00:00:00Z'),
    videoType: 'VIDEO' as const,
  };
}

describe('SyncService fault-tolerant pagination & status', () => {
  it('streams scraped pages to DB and marks COMPLETED when all tabs exhaust', async () => {
    const { service, prisma, youtubeService } = makeSyncService();
    (service as any).sleep = jest.fn().mockResolvedValue(undefined);
    prisma.channel.findUnique.mockResolvedValue({
      id: 'UCpZG4Vl2tqg5cIfGMocI2Ag',
      name: 'CFC India - Zac Poonen',
      category: 'Sermons',
      syncStatus: 'IDLE',
      syncCursor: null,
    });
    prisma.video.findMany = jest.fn().mockResolvedValue([]);
    youtubeService.hasApiKey.mockReturnValue(false);
    youtubeService.fetchChannelMetadata = jest.fn().mockResolvedValue(null);
    youtubeService.scrapeRssFeed.mockResolvedValue([]);
    youtubeService.scrapeChannelShortsTab = jest.fn().mockResolvedValue({
      videos: [],
      exhausted: true,
      stoppedEarly: false,
      batchesProcessed: 1,
    });
    youtubeService.scrapeChannelVideosTab.mockImplementation(async (_cid: string, opts: any) => {
      const p1 = [makeScrapedVideo('v1'), makeScrapedVideo('v2')];
      const p2 = [makeScrapedVideo('v3')];
      await opts.onPage?.(p1, 1);
      await opts.onPage?.(p2, 2);
      return { videos: [...p1, ...p2], exhausted: true, stoppedEarly: false, batchesProcessed: 2 };
    });

    await service.syncChannel('UCpZG4Vl2tqg5cIfGMocI2Ag', 'Sermons', true, { full: true });

    expect(prisma.video.upsert).toHaveBeenCalledTimes(3);
    expect(prisma.channel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ syncStatus: 'COMPLETED', syncCursor: null }),
      }),
    );
  });

  it('marks channel PARTIAL and preserves earlier pages when a tab fails mid-way', async () => {
    const { service, prisma, youtubeService } = makeSyncService();
    (service as any).sleep = jest.fn().mockResolvedValue(undefined);
    prisma.channel.findUnique.mockResolvedValue({
      id: 'UCpZG4Vl2tqg5cIfGMocI2Ag',
      name: 'CFC India - Zac Poonen',
      category: 'Sermons',
      syncStatus: 'IDLE',
      syncCursor: null,
    });
    prisma.video.findMany = jest.fn().mockResolvedValue([]);
    youtubeService.hasApiKey.mockReturnValue(false);
    youtubeService.fetchChannelMetadata = jest.fn().mockResolvedValue(null);
    youtubeService.scrapeRssFeed.mockResolvedValue([]);
    youtubeService.scrapeChannelShortsTab = jest.fn().mockResolvedValue({
      videos: [],
      exhausted: true,
      stoppedEarly: false,
      batchesProcessed: 1,
    });
    youtubeService.scrapeChannelVideosTab.mockImplementation(async (_cid: string, opts: any) => {
      const p1 = [makeScrapedVideo('v1'), makeScrapedVideo('v2')];
      await opts.onPage?.(p1, 1);
      return { videos: p1, exhausted: false, stoppedEarly: false, batchesProcessed: 2, error: 'ETIMEDOUT' };
    });

    await service.syncChannel('UCpZG4Vl2tqg5cIfGMocI2Ag', 'Sermons', true, { full: true });

    expect(prisma.video.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.channel.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ syncStatus: 'PARTIAL' }),
      }),
    );
  });

  it('stops incremental web scraper early unless full=true', async () => {
    const { service, prisma, youtubeService } = makeSyncService();
    (service as any).sleep = jest.fn().mockResolvedValue(undefined);
    prisma.channel.findUnique.mockResolvedValue({
      id: 'UC1',
      name: 'Test',
      category: 'Sermons',
      syncStatus: 'COMPLETED',
      syncCursor: null,
    });
    prisma.video.findMany = jest.fn().mockResolvedValue([
      { id: 'v1', channelId: 'UC1' }, { id: 'v2', channelId: 'UC1' },
    ]);
    youtubeService.hasApiKey.mockReturnValue(false);
    youtubeService.fetchChannelMetadata = jest.fn().mockResolvedValue(null);
    youtubeService.scrapeRssFeed.mockResolvedValue([]);
    youtubeService.scrapeChannelShortsTab = jest.fn().mockResolvedValue({
      videos: [],
      exhausted: true,
      stoppedEarly: false,
      batchesProcessed: 1,
    });

    let returnedFromOnPage: boolean | void;
    youtubeService.scrapeChannelVideosTab.mockImplementation(async (_cid: string, opts: any) => {
      returnedFromOnPage = await opts.onPage?.([makeScrapedVideo('v1'), makeScrapedVideo('v2')], 1);
      return {
        videos: [makeScrapedVideo('v1'), makeScrapedVideo('v2')],
        exhausted: false,
        stoppedEarly: returnedFromOnPage === false,
        batchesProcessed: 1,
      };
    });

    await service.syncChannel('UC1', 'Sermons', true, { full: false });
    expect(returnedFromOnPage).toBe(false);

    await service.syncChannel('UC1', 'Sermons', true, { full: true });
    expect(returnedFromOnPage).toBe(true);
  });

  it('calls videoPushService only for newly inserted videos across sync paths', async () => {
    const { service, prisma, youtubeService, videoPushService, cache } = makeSyncService();
    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([
        [
          'ws_new',
          {
            status: 'eligible',
            item: {
              snippet: {
                title: 'New WebSub Video',
                description: '',
                publishedAt: new Date().toISOString(),
                channelTitle: 'Grace',
              },
              contentDetails: { duration: 'PT5M' },
              statistics: { viewCount: '1' },
            },
          },
        ],
      ]),
    );
    prisma.channel.findUnique.mockResolvedValue({ id: 'UC1', name: 'Grace', category: 'Sermons' });
    prisma.video.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'ws_new' });
    prisma.video.upsert.mockResolvedValue({
      id: 'ws_new',
      title: 'New WebSub Video',
      channelId: 'UC1',
      channelName: 'Grace',
      thumbnail: 't.jpg',
      publishedAt: new Date(),
      type: 'VIDEO',
      mediaKind: 'VIDEO',
    });

    const xml = '<entry><yt:videoId>ws_new</yt:videoId><yt:channelId>UC1</yt:channelId><title>New</title></entry>';
    await service.handleWebSubPushNotification(xml);
    expect(videoPushService.notifyNewVideoIfEligible).toHaveBeenCalledTimes(1);

    // Second call where video already exists should not notify again
    await service.handleWebSubPushNotification(xml);
    expect(videoPushService.notifyNewVideoIfEligible).toHaveBeenCalledTimes(1);

    // Single video sync when new
    prisma.video.findUnique.mockResolvedValueOnce(null);
    await service.syncSingleVideo('ws_new');
    expect(videoPushService.notifyNewVideoIfEligible).toHaveBeenCalledTimes(2);
    expect(cache.invalidate).toHaveBeenCalledWith('videos', 'channels', 'video-search');
  });

  it('uses liveStreamingDetails.actualStartTime for premieres and livestreams in WebSub and single-video sync', async () => {
    const { service, prisma, youtubeService } = makeSyncService();
    const actualStart = '2026-12-25T10:00:00.000Z';
    const scheduledUpload = '2026-12-23T08:00:00.000Z';

    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([
        [
          'premiere_1',
          {
            status: 'eligible',
            item: {
              snippet: {
                title: 'Christmas Premiere',
                description: '',
                publishedAt: scheduledUpload,
                channelId: 'UC1',
                channelTitle: 'Grace',
                liveBroadcastContent: 'none',
              },
              liveStreamingDetails: { actualStartTime: actualStart },
              contentDetails: { duration: 'PT30M' },
              statistics: { viewCount: '50' },
            },
          },
        ],
      ]),
    );
    prisma.channel.findUnique.mockResolvedValue({ id: 'UC1', name: 'Grace', category: 'Sermons' });
    prisma.video.findUnique.mockResolvedValue(null);
    prisma.video.upsert.mockResolvedValue({
      id: 'premiere_1',
      title: 'Christmas Premiere',
      channelId: 'UC1',
      channelName: 'Grace',
      thumbnail: 't.jpg',
      publishedAt: new Date(actualStart),
      type: 'VIDEO',
      mediaKind: 'VIDEO',
    });

    await service.syncSingleVideo('premiere_1');

    expect(prisma.video.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ publishedAt: new Date(actualStart) }),
        update: expect.objectContaining({ publishedAt: new Date(actualStart) }),
      }),
    );
  });
});

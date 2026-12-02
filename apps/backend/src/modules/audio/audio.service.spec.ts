import { ConflictException } from '@nestjs/common';
import { AudioService } from './audio.service';
import { AudioController } from './audio.controller';
import { AUDIO_CAPABILITIES } from './audio.types';
import {
  buildRequestFingerprint,
  encodeAudioCursor,
} from './audio-cursor.helper';

function makeService() {
  const prisma = {
    audioSeries: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      aggregate: jest.fn().mockResolvedValue({
        _count: { id: 10 },
        _max: { updatedAt: new Date('2026-11-01T00:00:00Z') },
      }),
    },
    audioTrack: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    audioEditorialCollection: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
    $queryRaw: jest.fn().mockResolvedValue([]),
    channel: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const cache = {
    getOrSet: jest.fn((_ns: string, _key: string, _ttl: number, loader: () => Promise<any>) =>
      loader(),
    ),
    invalidate: jest.fn().mockResolvedValue(undefined),
  };
  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'AUDIO_CURSOR_SECRET') return 'unit-test-secret';
      if (key === 'AUDIO_COM_TOKEN') return 'test-audio-com-token';
      if (key === 'ADMIN_API_KEY') return 'admin-key';
      return undefined;
    }),
  };
  const service = new AudioService(
    prisma as any,
    cache as any,
    configService as any,
  );
  return { service, prisma, cache, configService };
}

afterEach(() => {
  const realFetch = (global as any).__originalFetch;
  if (realFetch) {
    (global as any).fetch = realFetch;
  }
  jest.restoreAllMocks();
});

function jsonResponse(body: unknown, ok = true, statusText = 'OK') {
  return {
    ok,
    status: ok ? 200 : 500,
    statusText,
    json: jest.fn().mockResolvedValue(body),
  } as any;
}

describe('AudioService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('syncCatalogFromGitHub (metadataHash delta sync & zero speaker)', () => {
    it('re-syncs a series when metadata/track title changes even if trackCount is unchanged', async () => {
      const { service, prisma, cache } = makeService();
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(jsonResponse({ revision: 'rev-2' }))
        .mockResolvedValueOnce(
          jsonResponse([
            {
              id: 's1',
              title: 'Romans Study',
              speaker: 'Legacy Speaker Should Be Stripped',
              category: 'Verse By Verse',
              language: 'English',
              trackCount: 2,
            },
          ]),
        )
        .mockResolvedValueOnce(
          jsonResponse({
            id: 's1',
            tracks: [
              {
                id: 't1',
                title: 'Romans 8 Edited Title',
                speaker: 'Legacy Speaker',
                audioUrl: 'https://cdn.example/t1.mp3',
                durationSeconds: 1200,
                scriptureBook: 'ROM',
                scriptureChapter: 8,
                publishedAt: '2026-09-01T00:00:00Z',
              },
              {
                id: 't2',
                title: 'Romans 9',
                audioUrl: 'https://cdn.example/t2.mp3',
                durationSeconds: 1400,
                scriptureBook: 'ROM',
                scriptureChapter: 9,
                publishedAt: '2026-09-10T00:00:00Z',
              },
            ],
          }),
        );

      prisma.audioSeries.findUnique.mockResolvedValue({
        id: 's1',
        title: 'Romans Study',
        trackCount: 2,
        metadataHash: 'old-hash-from-before-edit',
      });
      prisma.audioSeries.upsert.mockResolvedValue({ id: 's1' });
      prisma.audioTrack.createMany.mockResolvedValue({ count: 2 });

      const result = await service.syncCatalogFromGitHub();

      expect(result).toMatchObject({ success: true, updated: 1, skipped: 0 });
      expect(prisma.audioTrack.deleteMany).toHaveBeenCalledWith({
        where: { seriesId: 's1' },
      });
      expect(prisma.audioTrack.createMany).toHaveBeenCalledTimes(1);

      const upsertCall = prisma.audioSeries.upsert.mock.calls[0][0];
      expect(upsertCall.create).not.toHaveProperty('speaker');
      expect(upsertCall.update).not.toHaveProperty('speaker');
      expect(upsertCall.create.contentKinds).toEqual(['bibleTeaching']);
      expect(upsertCall.create.languages).toEqual(['en']);
      expect(upsertCall.create.latestPublishedAt).toEqual(
        new Date('2026-09-10T00:00:00Z'),
      );
      expect(upsertCall.create.metadataHash).toMatch(/^[a-f0-9]{64}$/);

      const createdTracks = prisma.audioTrack.createMany.mock.calls[0][0].data;
      expect(createdTracks[0]).not.toHaveProperty('speaker');
      expect(createdTracks[0].sequence).toBe(1);
      expect(createdTracks[1].sequence).toBe(2);
      expect(createdTracks[0].contentKind).toBe('bibleTeaching');
      expect(createdTracks[0].scriptureReferences).toEqual([
        expect.objectContaining({
          bookId: 45,
          bookCode: 'ROM',
          startChapter: 8,
        }),
      ]);

      expect(cache.invalidate).toHaveBeenCalledWith('audio');
    });

    it('skips DB track replacement when catalog metadataHash & trackCount match', async () => {
      const { service, prisma } = makeService();
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(jsonResponse({ revision: 'rev-3' }))
        .mockResolvedValueOnce(
          jsonResponse([
            {
              id: 's1',
              title: 'Songs Vol 1',
              category: 'Songs',
              trackCount: 5,
              metadataHash: 'matching-sha256-hash',
            },
          ]),
        );

      prisma.audioSeries.findUnique.mockResolvedValue({
        id: 's1',
        trackCount: 5,
        metadataHash: 'matching-sha256-hash',
      });

      const result = await service.syncCatalogFromGitHub();

      expect(result).toMatchObject({ success: true, updated: 0, skipped: 1 });
      expect(prisma.audioSeries.upsert).not.toHaveBeenCalled();
      expect(prisma.audioTrack.deleteMany).not.toHaveBeenCalled();
    });

    it('prunes all existing tracks when a series shrinks to zero tracks', async () => {
      const { service, prisma } = makeService();
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(jsonResponse({ revision: 'abc123' }))
        .mockResolvedValueOnce(
          jsonResponse([
            { id: 's1', title: 'S1', category: 'Songs', trackCount: 0 },
          ]),
        )
        .mockResolvedValueOnce(jsonResponse({ id: 's1', tracks: [] }));

      prisma.audioSeries.findUnique.mockResolvedValue({
        id: 's1',
        trackCount: 9,
        metadataHash: 'old',
      });
      prisma.audioSeries.upsert.mockResolvedValue({ id: 's1' });

      await service.syncCatalogFromGitHub();

      expect(prisma.audioTrack.deleteMany).toHaveBeenCalledWith({
        where: { seriesId: 's1' },
      });
      expect(prisma.audioTrack.createMany).not.toHaveBeenCalled();
      expect(prisma.audioSeries.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            collectionType: 'album',
            contentKinds: ['song'],
            trackCount: 0,
          }),
        }),
      );
    });
  });

  describe('getCatalog', () => {
    it('returns canonical catalog with capabilities, scopes, DB-aggregated topics/books, shelves, quickPicks, recentSeries, series, and zero speaker', async () => {
      const { service, prisma, cache } = makeService();

      prisma.audioSeries.count
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3);
      prisma.$queryRaw.mockResolvedValueOnce([
        { id: 'discipleship', count: 14 },
      ]);
      prisma.audioTrack.groupBy.mockResolvedValueOnce([
        { scriptureBook: 'ROM', _count: { id: 8 } },
      ]);
      prisma.audioEditorialCollection.findMany.mockResolvedValueOnce([
        {
          id: 'featured',
          title: 'Featured Series',
          description: 'Curated',
          artwork: null,
          memberEntityType: 'series',
          memberIds: ['s1'],
          scopes: ['all'],
          languages: ['en'],
          rank: 1,
          revision: '2',
          isActive: true,
        },
      ]);
      prisma.audioSeries.findMany
        .mockResolvedValueOnce([
          {
            id: 's1',
            title: 'Romans',
            description: 'Study',
            coverUrl: 'https://cdn/s1.jpg',
            trackCount: 16,
            category: 'Verse By Verse',
            language: 'English',
            collectionType: 'series',
            contentKinds: ['bibleTeaching'],
            languages: ['en'],
            topics: ['discipleship'],
            latestPublishedAt: new Date('2026-10-01T00:00:00Z'),
            channelId: 'ch1',
            channel: { name: 'CFC', thumbnail: 'https://cdn/ch.jpg' },
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 's1',
            title: 'Romans',
            description: 'Study',
            coverUrl: 'https://cdn/s1.jpg',
            trackCount: 16,
            category: 'Verse By Verse',
            language: 'English',
            collectionType: 'series',
            contentKinds: ['bibleTeaching'],
            languages: ['en'],
            topics: ['discipleship'],
            latestPublishedAt: new Date('2026-10-01T00:00:00Z'),
            channelId: 'ch1',
            channel: { name: 'CFC', thumbnail: 'https://cdn/ch.jpg' },
          },
        ]);
      prisma.audioTrack.findMany.mockResolvedValueOnce([
        {
          id: 't1',
          seriesId: 's1',
          title: 'Romans 8',
          sequence: 1,
          durationSeconds: 1800,
          audioUrl: 'https://cdn/t1.mp3',
          contentKind: 'bibleTeaching',
          languages: ['en'],
          topics: ['discipleship'],
          scriptureBook: 'ROM',
          scriptureChapter: 8,
          publishedAt: new Date('2026-10-01T00:00:00Z'),
          series: {
            id: 's1',
            title: 'Romans',
            coverUrl: 'https://cdn/s1.jpg',
            channelId: 'ch1',
            channel: { name: 'CFC', thumbnail: 'https://cdn/ch.jpg' },
          },
        },
      ]);

      const catalog = await service.getCatalog();

      expect(cache.getOrSet).toHaveBeenCalledWith(
        'audio',
        'catalog',
        900,
        expect.any(Function),
      );
      expect(catalog.capabilities).toEqual(AUDIO_CAPABILITIES);
      expect(catalog.topics).toEqual([
        { id: 'discipleship', label: 'Discipleship', count: 14 },
      ]);
      expect(catalog.books).toEqual([
        {
          bookId: 45,
          code: 'ROM',
          name: 'Romans',
          testament: 'NT',
          count: 8,
        },
      ]);
      expect(catalog.shelves).toHaveLength(1);
      expect(catalog.quickPicks).toHaveLength(1);
      expect(catalog.recentSeries).toHaveLength(1);
      expect(catalog.series).toEqual(catalog.recentSeries);
      expect(catalog.recentSeries[0].latestPublishedAt).toBe(
        '2026-10-01T00:00:00.000Z',
      );
      expect(JSON.stringify(catalog)).not.toContain('"speaker"');
    });
  });

  describe('browse & cursor validation', () => {
    it('paginates with take: limit+1 and issues verifiable HMAC cursor', async () => {
      const { service, prisma } = makeService();
      prisma.audioSeries.findMany.mockResolvedValueOnce([
        { id: 's1', title: 'S1', trackCount: 3, channel: null },
        { id: 's2', title: 'S2', trackCount: 4, channel: null },
        { id: 's3', title: 'S3', trackCount: 5, channel: null },
      ]);
      prisma.audioSeries.count.mockResolvedValueOnce(5);

      const page1 = await service.browse({
        scope: 'sermon',
        languages: ['en'],
        limit: 2,
      });

      expect(prisma.audioSeries.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 3,
          skip: 0,
          where: expect.objectContaining({
            contentKinds: { has: 'sermon' },
            languages: { hasSome: ['en'] },
          }),
        }),
      );
      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBe(5);
      expect(page1.isComplete).toBe(false);
      expect(page1.nextCursor).toBeTruthy();

      // Reject cursor when scope changes
      await expect(
        service.browse({
          scope: 'song',
          languages: ['en'],
          limit: 2,
          cursor: page1.nextCursor!,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects expired cursor with 409 CURSOR_EXPIRED', async () => {
      const { service } = makeService();
      const revision = '10-1793491200000';
      const fp = buildRequestFingerprint('browse', {
        revision,
        scope: 'all',
        entityType: 'series',
        languages: [],
        topics: [],
        bookId: null,
        channelIds: [],
        sort: 'recent',
        limit: 30,
      });
      const expiredCursor = encodeAudioCursor(
        { offset: 30, fp, exp: Math.floor(Date.now() / 1000) - 60 },
        'unit-test-secret',
      );

      try {
        await service.browse({ cursor: expiredCursor });
        fail('Expected ConflictException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ConflictException);
        expect(err.getStatus()).toBe(409);
        expect(err.getResponse()).toMatchObject({ code: 'CURSOR_EXPIRED' });
      }
    });
  });

  describe('getSeries (explicit track ordering)', () => {
    it('queries tracks ordered by sequence ASC, publishedAt ASC, id ASC with zero speaker', async () => {
      const { service, prisma } = makeService();
      prisma.audioSeries.findUnique.mockResolvedValueOnce({
        id: 's1',
        title: 'Sermon One',
        description: 'desc',
        coverUrl: 'http://covers/s1.jpg',
        trackCount: 1,
        category: 'General Sermons',
        language: 'English',
        collectionType: 'series',
        contentKinds: ['sermon'],
        languages: ['en'],
        topics: [],
        latestPublishedAt: new Date('2026-01-01T00:00:00Z'),
        channelId: 'UC1',
        channel: { name: 'CHENNAI CFC', thumbnail: 'http://thumbs/c.jpg' },
        tracks: [
          {
            id: 't1',
            seriesId: 's1',
            title: 'Track 1',
            sequence: 1,
            durationSeconds: 100,
            audioUrl: 'https://cdn/t1.mp3',
            ifCoverUrl: 'http://covers/t1.jpg',
            youtubeVideoId: 'abc',
            alignmentOffsetSeconds: 12,
          },
        ],
      });

      const series = await service.getSeries('s1');

      expect(prisma.audioSeries.findUnique).toHaveBeenCalledWith({
        where: { id: 's1' },
        include: {
          tracks: {
            orderBy: [
              { sequence: 'asc' },
              { publishedAt: 'asc' },
              { id: 'asc' },
            ],
          },
          channel: { select: { name: true, thumbnail: true } },
        },
      });
      expect(series).not.toBeNull();
      expect(series!).not.toHaveProperty('speaker');
      expect(series!.tracks[0]).not.toHaveProperty('speaker');
      expect(series!.tracks[0].alignmentOffsetSeconds).toBe(12);
    });
  });

  describe('search (scripture parsing & pagination)', () => {
    it('parses "Romans 8" and filters tracks by scriptureBook + scriptureChapter', async () => {
      const { service, prisma } = makeService();
      prisma.audioTrack.findMany.mockResolvedValueOnce([
        {
          id: 't-rom-8',
          seriesId: 's-rom',
          title: 'No Condemnation',
          sequence: 8,
          durationSeconds: 2400,
          audioUrl: 'https://cdn/rom8.mp3',
          scriptureBook: 'ROM',
          scriptureChapter: 8,
          series: { id: 's-rom', title: 'Romans', channel: null },
        },
      ]);
      prisma.audioTrack.count.mockResolvedValueOnce(1);

      const res = await service.search({
        q: 'Romans 8',
        type: 'track',
        limit: 10,
      });

      expect(res.type).toBe('track');
      expect(res.parsedScripture).toMatchObject({
        bookId: 45,
        bookCode: 'ROM',
        chapter: 8,
      });
      expect(prisma.audioTrack.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  expect.objectContaining({
                    scriptureChapter: 8,
                  }),
                ]),
              }),
            ]),
          }),
        }),
      );
      if (res.type === 'track') {
        expect(res.items).toHaveLength(1);
        expect(res.items[0].id).toBe('t-rom-8');
        expect(res.items[0]).not.toHaveProperty('speaker');
      }
    });

    it('AudioController.search returns rich grouped search response directly', async () => {
      const { service, configService } = makeService();
      const controller = new AudioController(configService as any, service);

      const response = await controller.search('grace');

      expect(response.data).toMatchObject({
        type: 'all',
        query: 'grace',
        series: [],
        seriesTotal: 0,
        tracks: [],
        tracksTotal: 0,
        channels: [],
        channelsTotal: 0,
        nextCursor: null,
        isComplete: true,
      });
    });
  });

  describe('Stream resolution & Track by YouTube ID', () => {
    it('returns JSON StreamResolution directly on GET /stream/:id', async () => {
      const { service, prisma, configService } = makeService();
      const controller = new AudioController(configService as any, service);

      prisma.audioTrack.findUnique.mockResolvedValueOnce({
        id: 't1',
        audioUrl: 'https://audio.com/12345678',
        streamUrl: null,
        fallbackUrl: 'https://cdn.example/fallback.mp3',
        seekable: true,
        alignmentOffsetSeconds: 15,
        youtubeVideoId: 'yt-123',
      });

      global.fetch = jest.fn().mockResolvedValue(
        jsonResponse({
          play: { url: 'https://s3.amazonaws.com/presigned.mp3' },
        }),
      );

      const response = await controller.getAudioStream('t1');

      expect(response).toEqual({
        data: expect.objectContaining({
          trackId: 't1',
          streamUrl: 'https://s3.amazonaws.com/presigned.mp3',
          seekable: true,
          fallbackUrls: ['https://cdn.example/fallback.mp3'],
          alignmentOffsetSeconds: 15,
          youtubeVideoId: 'yt-123',
        }),
      });
    });

    it('findTrackByYoutubeId includes alignmentOffsetSeconds and zero speaker', async () => {
      const { service, prisma } = makeService();
      prisma.audioTrack.findFirst.mockResolvedValueOnce({
        id: 't1',
        seriesId: 's1',
        title: 'Matched Track',
        sequence: 1,
        durationSeconds: 1800,
        audioUrl: 'https://cdn/t1.mp3',
        youtubeVideoId: 'vid-abc',
        alignmentOffsetSeconds: 22,
        series: {
          id: 's1',
          title: 'Series 1',
          channelId: 'ch1',
          channel: { name: 'CFC', thumbnail: null },
        },
      });

      const track = await service.findTrackByYoutubeId('vid-abc');
      expect(track).not.toBeNull();
      expect(track!.alignmentOffsetSeconds).toBe(22);
      expect(track!).not.toHaveProperty('speaker');
    });
  });
});

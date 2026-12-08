import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { VideosService } from './videos.service';

describe('VideosService — curated videos, search, and video requests', () => {
  const sampleResolved = {
    id: 'dQw4w9WgXcQ',
    title: 'Sample Sermon Video',
    description: 'Full sermon description',
    thumbnail: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    channelId: 'UCtest123',
    channelName: 'Grace Fellowship',
    channelThumbnail: 'https://yt3.ggpht.com/chan.jpg',
    publishedAt: new Date('2026-01-10T10:00:00Z'),
    duration: '12:34',
    durationSeconds: 754,
    viewCount: 1500,
    tags: ['sermon'],
    embeddable: true,
  };

  function makeHarness(overrides: {
    prisma?: any;
    youtube?: any;
    cache?: any;
    vector?: any;
  } = {}) {
    const prisma: any = {
      video: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      videoRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      videoGroup: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      channel: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      audioTrack: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
        upsert: jest.fn(),
      },
      audioSeries: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      ...(overrides.prisma || {}),
    };

    const configService: any = { get: jest.fn().mockReturnValue('') };
    const embeddingService: any = { generateEmbedding: jest.fn() };
    const cache: any =
      overrides.cache !== undefined
        ? overrides.cache
        : {
            getOrSet: jest.fn(async (_ns: string, _k: string, _ttl: number, fn: () => Promise<any>) =>
              fn(),
            ),
            invalidate: jest.fn().mockResolvedValue(undefined),
          };
    const youtube: any =
      overrides.youtube !== undefined
        ? overrides.youtube
        : {
            searchVideos: jest.fn().mockResolvedValue([]),
            resolveVideoForCuration: jest.fn().mockResolvedValue(sampleResolved),
          };
    const vector: any =
      overrides.vector !== undefined
        ? overrides.vector
        : {
            upsertVideos: jest.fn().mockResolvedValue(undefined),
            deleteIds: jest.fn().mockResolvedValue(undefined),
          };

    const push: any = {
      notifyAdminRequest: jest.fn().mockResolvedValue(undefined),
    };

    const service = new VideosService(
      prisma,
      configService,
      embeddingService,
      cache,
      youtube,
      vector,
      undefined,
      push,
    );

    return { service, prisma, cache, youtube, vector, push };
  }

  describe('searchYoutubeVideos', () => {
    it('returns empty array for blank query and throws if youtubeService missing', async () => {
      const { service } = makeHarness();
      expect(await service.searchYoutubeVideos('   ')).toEqual([]);

      const noYt = makeHarness({ youtube: null });
      await expect(noYt.service.searchYoutubeVideos('sermon')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('annotates search results with existing videos, pending requests, and synced channels', async () => {
      const { service, prisma, youtube } = makeHarness({ cache: null });
      youtube.searchVideos.mockResolvedValue([
        {
          id: 'vid11111111',
          title: 'Existing Video',
          thumbnail: 't1',
          channelId: 'ch1',
          channelName: 'Ch 1',
          duration: '10:00',
          durationSeconds: 600,
          viewCount: 100,
          videoType: 'VIDEO',
          embeddable: true,
        },
        {
          id: 'vid22222222',
          title: 'Pending Song',
          thumbnail: 't2',
          channelId: 'ch2',
          channelName: 'Ch 2',
          duration: '4:00',
          durationSeconds: 240,
          viewCount: 50,
          videoType: 'VIDEO',
          embeddable: true,
        },
      ]);
      prisma.video.findMany.mockResolvedValue([
        {
          id: 'vid11111111',
          mediaKind: 'VIDEO',
          groupId: 'g1',
          channelId: null,
          group: { name: 'Grace' },
          channel: null,
        },
      ]);
      prisma.videoRequest.findMany.mockResolvedValue([
        { youtubeVideoId: 'vid22222222', requestedKind: 'SONG' },
      ]);
      prisma.channel.findMany.mockResolvedValue([{ id: 'ch1' }]);

      const res = await service.searchYoutubeVideos('grace');
      expect(res).toHaveLength(2);
      expect(res[0]).toMatchObject({
        id: 'vid11111111',
        isExisting: true,
        existingMediaKind: 'VIDEO',
        existingGroupId: 'g1',
        existingGroupName: 'Grace',
        isPending: false,
        isChannelSynced: true,
      });
      expect(res[1]).toMatchObject({
        id: 'vid22222222',
        isExisting: false,
        isPending: true,
        pendingKind: 'SONG',
        isChannelSynced: false,
      });
    });

    it('uses cache when configured', async () => {
      const { service, cache, youtube } = makeHarness();
      youtube.searchVideos.mockResolvedValue([]);
      expect(await service.searchYoutubeVideos('worship')).toEqual([]);
      expect(cache.getOrSet).toHaveBeenCalledWith(
        'video-search',
        'yt-search:worship',
        900,
        expect.any(Function),
      );
    });

    it('still returns resolved metadata if Postgres enrichment fails', async () => {
      const { service, prisma, youtube } = makeHarness({ cache: null });
      youtube.searchVideos.mockResolvedValue([sampleResolved]);
      prisma.video.findMany.mockRejectedValueOnce(new Error('db unavailable'));
      const res = await service.searchYoutubeVideos('https://youtu.be/dQw4w9WgXcQ');
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe(sampleResolved.id);
    });
  });

  describe('listCuratedVideos', () => {
    it('filters by groupId, ungrouped flag, and mediaKind', async () => {
      const { service, prisma } = makeHarness();
      prisma.video.findMany.mockResolvedValue([
        {
          id: 'v1',
          title: 'Curated 1',
          groupId: null,
          group: null,
          channel: null,
          pipelineStatus: { ingest: 'DONE' },
        },
      ]);

      const rows = await service.listCuratedVideos({ ungrouped: true, mediaKind: 'SONG' });
      expect(rows).toHaveLength(1);
      expect(prisma.video.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ groupId: null, mediaKind: 'SONG' }),
        }),
      );

      await service.listCuratedVideos({ groupId: 'g1', q: 'faith' });
      expect(prisma.video.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ groupId: 'g1', AND: expect.any(Array) }),
        }),
      );
    });
  });

  describe('submitVideoRequest', () => {
    it('submits a new video request, notifies admin push, and invalidates search cache', async () => {
      const { service, prisma, cache, push } = makeHarness();
      prisma.videoRequest.create.mockResolvedValue({
        id: 'req-1',
        youtubeVideoId: sampleResolved.id,
        title: sampleResolved.title,
        submittedBy: 'user-1',
        requestedKind: 'SONG',
        status: 'PENDING',
      });
      push.notifyAdminRequest.mockRejectedValueOnce(new Error('fcm down'));

      const res = await service.submitVideoRequest(
        {
          videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
          requestedKind: 'SONG',
          requestedGroupName: 'Hymns',
          notes: 'Great hymn',
        },
        'user-1',
      );

      expect(res.status).toBe('submitted');
      expect(res.request.id).toBe('req-1');
      expect(cache.invalidate).toHaveBeenCalledWith('video-search');
      expect(push.notifyAdminRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'video',
          requestId: 'req-1',
          mediaKind: 'SONG',
        }),
      );

      prisma.videoGroup.findUnique.mockResolvedValueOnce({ name: 'Grace', iconName: 'church' });
      await service.submitVideoRequest({ videoUrl: sampleResolved.id, groupId: 'g1' }, 'user-2');
      expect(prisma.videoGroup.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'g1' } }),
      );
    });

    it('rejects duplicates, pending duplicates, and per-user rate limit', async () => {
      const { service, prisma } = makeHarness();

      prisma.video.findUnique.mockResolvedValueOnce({ id: sampleResolved.id, title: 'Already Here' });
      await expect(
        service.submitVideoRequest({ videoUrl: sampleResolved.id }, 'user-1'),
      ).rejects.toThrow(ConflictException);

      prisma.videoRequest.findFirst.mockResolvedValueOnce({ id: 'req-existing' });
      await expect(
        service.submitVideoRequest({ videoUrl: sampleResolved.id }, 'user-1'),
      ).rejects.toThrow(ConflictException);

      prisma.videoRequest.count.mockResolvedValueOnce(10);
      await expect(
        service.submitVideoRequest({ videoUrl: sampleResolved.id }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listVideoRequests, approveVideoRequest, rejectVideoRequest', () => {
    it('lists requests and rejects with optional reason', async () => {
      const { service, prisma } = makeHarness();
      prisma.videoRequest.findMany.mockResolvedValue([{ id: 'r1', status: 'PENDING' }]);
      expect(await service.listVideoRequests()).toHaveLength(1);
      expect(await service.listVideoRequests('PENDING')).toHaveLength(1);

      prisma.videoRequest.findUnique.mockResolvedValueOnce(null);
      await expect(service.rejectVideoRequest('missing')).rejects.toThrow(NotFoundException);

      prisma.videoRequest.findUnique.mockResolvedValueOnce({ id: 'r1', notes: 'orig' });
      prisma.videoRequest.update.mockResolvedValueOnce({ id: 'r1', status: 'REJECTED' });
      const rej = await service.rejectVideoRequest('r1', 'off topic');
      expect(rej.status).toBe('rejected');
    });

    it('approves a pending request and handles already-approved idempotently', async () => {
      const { service, prisma, vector } = makeHarness();

      prisma.videoRequest.findUnique.mockResolvedValueOnce({
        id: 'r1',
        status: 'APPROVED',
        youtubeVideoId: sampleResolved.id,
      });
      prisma.video.findUnique.mockResolvedValueOnce({
        id: sampleResolved.id,
        title: 'Already',
        group: null,
        channel: null,
      });
      const already = await service.approveVideoRequest('r1', {});
      expect(already.status).toBe('approved');

      const pendingReq = {
        id: 'r2',
        status: 'PENDING',
        youtubeVideoId: sampleResolved.id,
        requestedKind: 'VIDEO',
        requestedGroupName: 'Sermons',
        requestedGroupIcon: null,
      };
      prisma.videoRequest.findUnique
        .mockResolvedValueOnce(pendingReq)
        .mockResolvedValueOnce(pendingReq);
      prisma.videoGroup.create.mockResolvedValueOnce({
        id: 'grp-1',
        name: 'Sermons',
        slug: 'sermons',
      });
      prisma.video.upsert.mockResolvedValueOnce({
        id: sampleResolved.id,
        title: sampleResolved.title,
        mediaKind: 'VIDEO',
        groupId: 'grp-1',
        group: { id: 'grp-1', name: 'Sermons' },
        channel: null,
      });
      prisma.videoRequest.update.mockResolvedValueOnce({ id: 'r2', status: 'APPROVED' });

      const approved = await service.approveVideoRequest('r2', { mediaKind: 'VIDEO' });
      expect(approved.status).toBe('approved');
      expect(vector.upsertVideos).toHaveBeenCalled();
    });
  });

  describe('addCuratedVideo, updateCuratedVideo, deleteCuratedVideo', () => {
    it('adds a SONG curated video, syncs audio series, and removes vector index', async () => {
      const { service, prisma, vector } = makeHarness();
      prisma.videoGroup.create.mockResolvedValueOnce({
        id: 'grp-songs',
        name: 'Worship',
        slug: 'worship',
      });
      prisma.video.upsert.mockResolvedValueOnce({
        id: sampleResolved.id,
        title: sampleResolved.title,
        thumbnail: sampleResolved.thumbnail,
        duration: sampleResolved.duration,
        publishedAt: sampleResolved.publishedAt,
        mediaKind: 'SONG',
        groupId: 'grp-songs',
        group: { id: 'grp-songs', name: 'Worship' },
        channel: null,
      });

      const res = await service.addCuratedVideo({
        videoUrlOrId: sampleResolved.id,
        mediaKind: 'SONG',
        newGroupName: 'Worship',
      });

      expect(res.status).toBe('added');
      expect(res.embeddableWarning).toBe(false);
      expect(vector.deleteIds).toHaveBeenCalledWith([sampleResolved.id]);
      expect(prisma.$executeRawUnsafe).toHaveBeenCalled();
    });

    it('moves existing audio track into group audioSeries when video has audioUrl', async () => {
      const { service, prisma } = makeHarness();
      prisma.audioTrack.findMany.mockResolvedValueOnce([{ seriesId: 'grp-old' }]);
      prisma.videoGroup.create.mockResolvedValueOnce({
        id: 'grp-songs',
        name: 'Worship',
        slug: 'worship',
      });
      prisma.video.upsert.mockResolvedValueOnce({
        id: sampleResolved.id,
        title: sampleResolved.title,
        thumbnail: sampleResolved.thumbnail,
        duration: sampleResolved.duration,
        publishedAt: sampleResolved.publishedAt,
        audioUrl: 'https://cdn.example/song.m4a',
        mediaKind: 'SONG',
        groupId: 'grp-songs',
        group: { id: 'grp-songs', name: 'Worship' },
        channel: null,
      });

      const res = await service.addCuratedVideo({
        videoUrlOrId: sampleResolved.id,
        mediaKind: 'SONG',
        newGroupName: 'Worship',
      });
      expect(res.status).toBe('added');
      expect(prisma.audioSeries.upsert).toHaveBeenCalled();
      expect(prisma.audioTrack.updateMany).toHaveBeenCalled();
    });

    it('updates curated video mediaKind and group', async () => {
      const { service, prisma, vector } = makeHarness();
      prisma.video.findUnique.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'SONG',
        group: null,
        channel: null,
        curatedAt: null,
      });
      prisma.video.update.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'VIDEO',
        groupId: null,
        group: null,
        channel: null,
      });

      const res = await service.updateCuratedVideo(sampleResolved.id, {
        mediaKind: 'VIDEO',
        groupId: null,
      });
      expect(res.status).toBe('updated');
      expect(vector.upsertVideos).toHaveBeenCalled();

      // Updating to SONG deletes vector index and moving to SHORT cleans up audioTrack
      prisma.video.findUnique.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'VIDEO',
        group: null,
        channel: null,
        curatedAt: new Date(),
      });
      prisma.video.update.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'SONG',
        groupId: null,
        group: null,
        channel: null,
      });
      await service.updateCuratedVideo(sampleResolved.id, { mediaKind: 'SONG' });
      expect(vector.deleteIds).toHaveBeenCalledWith([sampleResolved.id]);

      prisma.video.findUnique.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'VIDEO',
        group: null,
        channel: null,
        curatedAt: new Date(),
      });
      prisma.video.update.mockResolvedValueOnce({
        id: sampleResolved.id,
        mediaKind: 'SHORT',
        groupId: null,
        group: null,
        channel: null,
      });
      prisma.audioTrack.findMany.mockResolvedValueOnce([{ seriesId: 'grp-old' }]);
      prisma.audioTrack.count.mockResolvedValueOnce(1);
      prisma.audioTrack.findFirst.mockResolvedValueOnce({ publishedAt: new Date() });
      await service.updateCuratedVideo(sampleResolved.id, { mediaKind: 'SHORT' });
      expect(prisma.audioTrack.deleteMany).toHaveBeenCalledWith({
        where: { youtubeVideoId: sampleResolved.id },
      });
    });

    it('detaches channel-owned videos on delete and deletes standalone videos + empty grp audio series', async () => {
      const { service, prisma, vector } = makeHarness();

      prisma.video.findUnique.mockResolvedValueOnce(null);
      await expect(service.deleteCuratedVideo('missing')).rejects.toThrow(NotFoundException);

      prisma.video.findUnique.mockResolvedValueOnce({
        id: 'ch-vid',
        channelId: 'UC123',
        groupId: 'g1',
        curatedAt: new Date(),
      });
      const detached = await service.deleteCuratedVideo('ch-vid');
      expect(detached).toEqual({ status: 'detached', id: 'ch-vid' });

      prisma.video.findUnique.mockResolvedValueOnce({
        id: 'standalone-1',
        channelId: null,
        groupId: 'g1',
        curatedAt: new Date(),
      });
      prisma.audioTrack.findMany.mockResolvedValueOnce([{ seriesId: 'grp-g1' }]);
      prisma.audioTrack.count.mockResolvedValueOnce(0);
      const deleted = await service.deleteCuratedVideo('standalone-1');
      expect(deleted).toEqual({ status: 'deleted', id: 'standalone-1' });
      expect(prisma.audioSeries.deleteMany).toHaveBeenCalledWith({ where: { id: 'grp-g1' } });
      expect(vector.deleteIds).toHaveBeenCalledWith(['standalone-1']);
    });

    it('enqueues pending audio extraction when adminAudioProcessor is provided and handles missing youtubeService', async () => {
      const adminAudioProcessor: any = {
        enqueuePendingVideo: jest.fn().mockResolvedValue(undefined),
      };
      const noYt = makeHarness({ youtube: null });
      await expect(
        noYt.service.submitVideoRequest({ videoUrl: sampleResolved.id }),
      ).rejects.toThrow(ServiceUnavailableException);
      await expect(noYt.service.approveVideoRequest('r1', {})).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(
        noYt.service.addCuratedVideo({ videoUrlOrId: sampleResolved.id, mediaKind: 'VIDEO' }),
      ).rejects.toThrow(ServiceUnavailableException);

      const { service, prisma } = makeHarness();
      (service as any).adminAudioProcessor = adminAudioProcessor;
      prisma.video.upsert.mockResolvedValueOnce({
        id: sampleResolved.id,
        title: sampleResolved.title,
        mediaKind: 'VIDEO',
        groupId: null,
        group: null,
        channel: null,
      });
      await service.addCuratedVideo({
        videoUrlOrId: sampleResolved.id,
        mediaKind: 'VIDEO',
      });
      expect(adminAudioProcessor.enqueuePendingVideo).toHaveBeenCalled();

      // deleteCuratedVideo updates remaining track count when series still has tracks
      prisma.video.findUnique.mockResolvedValueOnce({
        id: 'standalone-2',
        channelId: null,
        groupId: null,
        curatedAt: new Date(),
      });
      prisma.audioTrack.findMany.mockResolvedValueOnce([{ seriesId: 'custom-series' }]);
      prisma.audioTrack.count.mockResolvedValueOnce(2);
      prisma.audioTrack.findFirst.mockResolvedValueOnce({
        publishedAt: new Date('2026-02-01T00:00:00Z'),
      });
      await service.deleteCuratedVideo('standalone-2');
      expect(prisma.audioSeries.updateMany).toHaveBeenCalledWith({
        where: { id: 'custom-series' },
        data: { trackCount: 2, latestPublishedAt: new Date('2026-02-01T00:00:00Z') },
      });
    });

    it('filters findAll and buildBaseFilterSql by channelId IS NULL when curatedOnly=true', async () => {
      const { service, prisma } = makeHarness();
      await service.findAll({ curatedOnly: true, type: 'VIDEO' });
      expect(prisma.video.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{ channelId: null }]),
          }),
        }),
      );

      await service.findAll({ curatedOnly: 'true', groupId: 'g1', type: 'SHORT' });
      expect(prisma.video.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{ channelId: null }, { groupId: 'g1' }]),
          }),
        }),
      );

      const sql1 = (service as any).buildBaseFilterSql({ curatedOnly: true, groupId: 'g1' });
      expect(sql1.clause).toContain('v."channelId" IS NULL');
      expect(sql1.clause).toContain('v."groupId" = $');

      const sql2 = (service as any).buildBaseFilterSql({ curatedOnly: true, groupIds: ['g1', 'g2'] });
      expect(sql2.clause).toContain('v."channelId" IS NULL');
      expect(sql2.clause).toContain('ANY($');
    });
  });
});

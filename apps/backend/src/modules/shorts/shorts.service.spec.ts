import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ShortsController } from './shorts.controller';
import { ShortsService } from './shorts.service';

function makeShortsService(config: Record<string, any> = {}, withVector = false) {
  const configService = {
    get: jest.fn((key: string) => config[key]),
  };
  const prisma = {
    dailyQuotaLog: {
      findUnique: jest.fn().mockResolvedValue({ date: '2026-11-22', unitsConsumed: 0, unitsLimit: 10000 }),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    shortCreation: {
      upsert: jest.fn().mockResolvedValue({ id: 'sc1', youtubeVideoId: 'short_ok' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    shortRequest: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    video: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'short_ok' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    channel: {
      upsert: jest.fn().mockResolvedValue({}),
    },
  };
  const youtubeService = {
    verifyVideosVisibility: jest.fn(),
  };
  const cache = {
    invalidate: jest.fn().mockResolvedValue(undefined),
  };
  const videoVector = withVector
    ? {
        upsertVideos: jest.fn().mockResolvedValue({ upserted: 1, skipped: 0 }),
      }
    : undefined;

  const service = new ShortsService(
    configService as any,
    prisma as any,
    youtubeService as any,
    cache as any,
    videoVector as any,
  );
  return { service, prisma, youtubeService, cache, videoVector };
}

describe('ShortsService.recordCreation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects private Short before writing ShortCreation, Video, or incrementing quota', async () => {
    const { service, prisma, youtubeService } = makeShortsService();
    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([['priv_short', { videoId: 'priv_short', status: 'private' }]]),
    );

    await expect(
      service.recordCreation({
        youtubeVideoId: 'priv_short',
        title: 'Private Short Title',
        userId: 'u1',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.shortCreation.upsert).not.toHaveBeenCalled();
    expect(prisma.video.upsert).not.toHaveBeenCalled();
    expect(prisma.dailyQuotaLog.update).not.toHaveBeenCalled();
    expect(prisma.video.deleteMany).toHaveBeenCalledWith({ where: { id: 'priv_short' } });
    expect(prisma.shortCreation.deleteMany).toHaveBeenCalledWith({
      where: { youtubeVideoId: 'priv_short' },
    });
  });

  it('rejects unavailable Short without deleting existing records or writing new ones', async () => {
    const { service, prisma, youtubeService } = makeShortsService();
    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([['missing_short', { videoId: 'missing_short', status: 'unavailable' }]]),
    );

    await expect(
      service.recordCreation({
        youtubeVideoId: 'missing_short',
        title: 'Missing Short',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.shortCreation.upsert).not.toHaveBeenCalled();
    expect(prisma.video.upsert).not.toHaveBeenCalled();
    expect(prisma.video.deleteMany).not.toHaveBeenCalled();
  });

  it('fails closed with ServiceUnavailableException on YouTube API error', async () => {
    const { service, prisma, youtubeService } = makeShortsService();
    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([['err_short', { videoId: 'err_short', status: 'error', errorMessage: 'timeout' }]]),
    );

    await expect(
      service.recordCreation({
        youtubeVideoId: 'err_short',
        title: 'Error Short',
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    expect(prisma.shortCreation.upsert).not.toHaveBeenCalled();
    expect(prisma.video.upsert).not.toHaveBeenCalled();
    expect(prisma.video.deleteMany).not.toHaveBeenCalled();
  });

  it('writes ShortCreation and Video when video is verified eligible (public or unlisted)', async () => {
    const { service, prisma, youtubeService } = makeShortsService();
    youtubeService.verifyVideosVisibility.mockResolvedValue(
      new Map([
        [
          'short_ok',
          {
            videoId: 'short_ok',
            status: 'eligible',
            item: { id: 'short_ok', status: { privacyStatus: 'unlisted' }, snippet: { title: 'Ok' } },
          },
        ],
      ]),
    );

    const res = await service.recordCreation({
      youtubeVideoId: 'short_ok',
      title: 'Ok',
      userId: 'u1',
    });

    expect(youtubeService.verifyVideosVisibility).toHaveBeenCalledWith(['short_ok'], {
      allowShortsOAuth: true,
    });
    expect(prisma.shortCreation.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.video.upsert).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ id: 'sc1', youtubeVideoId: 'short_ok' });
  });
});

describe('ShortsService.getMyCreations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('queries shortCreation with userId/userEmail and video with creatorUserId/creatorEmail', async () => {
    const { service, prisma } = makeShortsService();
    prisma.shortCreation.findMany.mockResolvedValue([
      {
        youtubeVideoId: 'yt_short_1',
        title: 'My Short',
        sourceVideoId: 'src_1',
        clipStartTime: 10,
        clipEndTime: 40,
        cropOffsetX: 0,
        privacyStatus: 'unlisted',
        createdAt: new Date('2026-11-26T00:00:00Z'),
      },
    ]);
    prisma.video.findMany.mockResolvedValue([]);

    const res = await service.getMyCreations('u1', 'u1@example.com');

    expect(prisma.shortRequest.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ userId: 'u1' }, { userEmail: 'u1@example.com' }],
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(prisma.shortCreation.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ userId: 'u1' }, { userEmail: 'u1@example.com' }],
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(prisma.video.findMany).toHaveBeenCalledWith({
      where: {
        type: 'SHORT',
        OR: [{ creatorUserId: 'u1' }, { creatorEmail: 'u1@example.com' }],
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      id: 'yt_short_1',
      requestId: null,
      youtubeVideoId: 'yt_short_1',
      status: 'PUBLISHED',
      rawStatus: 'PUBLISHED',
    });
  });

  it('normalizes ShortRequest statuses into SUBMITTED / PUBLISHED / FAILED and deduplicates by youtubeVideoId', async () => {
    const { service, prisma } = makeShortsService();
    const now = new Date('2026-12-14T02:00:00Z');
    prisma.shortRequest.findMany.mockResolvedValue([
      {
        id: 'req-pending',
        status: 'PENDING',
        userId: 'u1',
        userEmail: 'u1@example.com',
        creatorName: 'Arul',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        sourceVideoThumbnail: 'https://img/src1.jpg',
        sourceChannelId: 'UC_SRC',
        sourceChannelName: 'Grace Tamil',
        sourceChannelThumbnail: 'https://img/ch.jpg',
        language: 'Tamil',
        title: 'Pending Clip',
        clipStartTime: 5,
        clipEndTime: 35,
        durationSeconds: 30,
        cropOffsetX: 0.25,
        framingMode: 'portrait9x16',
        publishedYoutubeId: null,
        errorMessage: null,
        createdAt: new Date(now.getTime() + 5000),
      },
      {
        id: 'req-processing',
        status: 'PROCESSING',
        userId: 'u1',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        title: 'Processing Clip',
        clipStartTime: 10,
        clipEndTime: 40,
        durationSeconds: 30,
        cropOffsetX: 0,
        framingMode: 'portrait9x16',
        createdAt: new Date(now.getTime() + 4000),
      },
      {
        id: 'req-uploading',
        status: 'UPLOADING',
        userId: 'u1',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        title: 'Uploading Clip',
        clipStartTime: 10,
        clipEndTime: 40,
        durationSeconds: 30,
        cropOffsetX: 0,
        framingMode: 'portrait9x16',
        createdAt: new Date(now.getTime() + 3000),
      },
      {
        id: 'req-deferred',
        status: 'QUOTA_DEFERRED',
        userId: 'u1',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        title: 'Deferred Clip',
        clipStartTime: 10,
        clipEndTime: 40,
        durationSeconds: 30,
        cropOffsetX: 0,
        framingMode: 'portrait9x16',
        createdAt: new Date(now.getTime() + 2000),
      },
      {
        id: 'req-published',
        status: 'PUBLISHED',
        userId: 'u1',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        sourceChannelId: 'UC_SRC',
        sourceChannelName: 'Grace Tamil',
        language: 'Tamil',
        title: 'Published Clip',
        clipStartTime: 10,
        clipEndTime: 55,
        durationSeconds: 45,
        cropOffsetX: 0,
        framingMode: 'portrait9x16',
        publishedYoutubeId: 'yt_dup_1',
        processedAt: now,
        createdAt: new Date(now.getTime() + 1000),
      },
      {
        id: 'req-failed',
        status: 'FAILED',
        userId: 'u1',
        sourceVideoId: 'src-1',
        sourceVideoTitle: 'Sermon 1',
        title: 'Failed Clip',
        clipStartTime: 10,
        clipEndTime: 30,
        durationSeconds: 20,
        cropOffsetX: 0,
        framingMode: 'portrait9x16',
        errorMessage: 'ffmpeg failed',
        createdAt: now,
      },
    ]);
    // Legacy ShortCreation & Video contain duplicate yt_dup_1 and one standalone legacy yt_legacy
    prisma.shortCreation.findMany.mockResolvedValue([
      {
        youtubeVideoId: 'yt_dup_1',
        title: 'Published Clip',
        thumbnail: 'https://img/dup.jpg',
        createdAt: now,
      },
      {
        youtubeVideoId: 'yt_legacy',
        sourceVideoId: 'src-old',
        title: 'Legacy Clip',
        createdAt: new Date(now.getTime() - 1000),
      },
    ]);
    prisma.video.findMany.mockResolvedValue([
      {
        id: 'yt_dup_1',
        title: 'Published Clip',
        thumbnail: 'https://img/dup.jpg',
        createdAt: now,
        publishedAt: now,
      },
    ]);

    const res = await service.getMyCreations('u1', 'u1@example.com');

    expect(res).toHaveLength(7);
    expect(res.map((r) => [r.requestId, r.rawStatus, r.status])).toEqual([
      ['req-pending', 'PENDING', 'SUBMITTED'],
      ['req-processing', 'PROCESSING', 'SUBMITTED'],
      ['req-uploading', 'UPLOADING', 'SUBMITTED'],
      ['req-deferred', 'QUOTA_DEFERRED', 'SUBMITTED'],
      ['req-published', 'PUBLISHED', 'PUBLISHED'],
      ['req-failed', 'FAILED', 'FAILED'],
      [null, 'PUBLISHED', 'PUBLISHED'],
    ]);

    const published = res[4];
    expect(published).toMatchObject({
      id: 'yt_dup_1',
      requestId: 'req-published',
      youtubeVideoId: 'yt_dup_1',
      thumbnailUrl: 'https://img/dup.jpg',
      sourceChannelId: 'UC_SRC',
      sourceChannelName: 'Grace Tamil',
      language: 'Tamil',
      status: 'PUBLISHED',
      rawStatus: 'PUBLISHED',
    });
    expect(res[5].errorMessage).toBe('ffmpeg failed');
    expect(res[6].id).toBe('yt_legacy');
  });
});

describe('ShortsService.createRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('validates sourceVideoId, title, and clip duration between 1 and 180 seconds', async () => {
    const { service, prisma } = makeShortsService();

    await expect(
      service.createRequest({
        sourceVideoId: '  ',
        title: 'Valid',
        clipStartTime: 0,
        clipEndTime: 30,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRequest({
        sourceVideoId: 'vid1',
        title: '  ',
        clipStartTime: 0,
        clipEndTime: 30,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRequest({
        sourceVideoId: 'vid1',
        title: 'Too Short',
        clipStartTime: 10,
        clipEndTime: 10.5,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRequest({
        sourceVideoId: 'vid1',
        title: 'Too Long',
        clipStartTime: 0,
        clipEndTime: 181,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRequest({
        sourceVideoId: 'vid1',
        title: 'Negative Start',
        clipStartTime: -2,
        clipEndTime: 20,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.shortRequest.create).not.toHaveBeenCalled();
  });

  it('resolves authoritative channel and language from source video and returns normalized SUBMITTED status', async () => {
    const { service, prisma } = makeShortsService();
    prisma.video.findUnique.mockResolvedValue({
      id: 'src_vid_1',
      title: 'Sunday Sermon on Faith',
      thumbnail: 'https://img/src.jpg',
      channelId: 'UC_PASTOR',
      channelName: 'CFC Tamil',
      channelThumbnail: 'https://img/ch.jpg',
      category: 'Sermons',
      metadata: { language: 'English' },
      channel: {
        id: 'UC_PASTOR',
        name: 'CFC Tamil',
        thumbnail: 'https://img/ch.jpg',
        language: 'Tamil',
        category: 'Sermons',
      },
    });
    prisma.shortRequest.create.mockImplementation(async ({ data }: any) => ({
      id: 'req-uuid-1',
      ...data,
      publishedYoutubeId: null,
      errorMessage: null,
      createdAt: new Date('2026-12-14T00:00:00Z'),
      updatedAt: new Date('2026-12-14T00:00:00Z'),
    }));

    const res = await service.createRequest({
      sourceVideoId: 'src_vid_1',
      title: 'Walk by Faith',
      description: 'Key sermon highlight',
      clipStartTime: 120.2,
      clipEndTime: 165.4,
      cropOffsetX: -0.3,
      framingMode: 'portrait9x16',
      userId: 'user-1',
      userEmail: 'user@example.com',
      creatorName: 'Arul',
      sourceChannelId: 'UC_SPOOFED',
      language: 'English',
    });

    expect(prisma.video.findUnique).toHaveBeenCalledWith({
      where: { id: 'src_vid_1' },
      include: { channel: true },
    });
    expect(prisma.shortRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'PENDING',
        userId: 'user-1',
        userEmail: 'user@example.com',
        creatorName: 'Arul',
        sourceVideoId: 'src_vid_1',
        sourceVideoTitle: 'Sunday Sermon on Faith',
        sourceVideoThumbnail: 'https://img/src.jpg',
        sourceChannelId: 'UC_PASTOR',
        sourceChannelName: 'CFC Tamil',
        sourceChannelThumbnail: 'https://img/ch.jpg',
        language: 'Tamil',
        category: 'Sermons',
        title: 'Walk by Faith',
        clipStartTime: 120.2,
        clipEndTime: 165.4,
        durationSeconds: 45,
        cropOffsetX: -0.3,
        framingMode: 'portrait9x16',
      }),
    });
    expect(res).toMatchObject({
      id: 'req-uuid-1',
      requestId: 'req-uuid-1',
      status: 'SUBMITTED',
      rawStatus: 'PENDING',
      sourceChannelId: 'UC_PASTOR',
      language: 'Tamil',
      publishedAt: null,
    });
  });

  it('falls back to metadata language and request body fields when source video or channel lacks them', async () => {
    const { service, prisma } = makeShortsService();
    prisma.video.findUnique.mockResolvedValue(null);
    prisma.shortRequest.create.mockImplementation(async ({ data }: any) => ({
      id: 'req-uuid-2',
      ...data,
      createdAt: new Date('2026-12-14T00:00:00Z'),
    }));

    const res = await service.createRequest({
      sourceVideoId: 'ext_vid',
      sourceVideoTitle: 'External Video Title',
      sourceVideoThumbnail: 'https://img/ext.jpg',
      sourceChannelId: 'UC_FALLBACK',
      sourceChannelName: 'Fallback Channel',
      language: 'Hindi',
      category: 'Testimonies',
      title: 'Clip Title',
      clipStartTime: 0,
      clipEndTime: 30,
      userId: 'u2',
    });

    expect(res).toMatchObject({
      sourceVideoTitle: 'External Video Title',
      sourceChannelId: 'UC_FALLBACK',
      sourceChannelName: 'Fallback Channel',
      language: 'Hindi',
      category: 'Testimonies',
      status: 'SUBMITTED',
      rawStatus: 'PENDING',
    });
  });
});

describe('ShortsService.cancelRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws NotFoundException when request does not exist', async () => {
    const { service, prisma } = makeShortsService();
    prisma.shortRequest.findUnique.mockResolvedValue(null);

    await expect(service.cancelRequest('missing', 'u1')).rejects.toThrow(NotFoundException);
  });

  it('throws ForbiddenException when caller does not own the request', async () => {
    const { service, prisma } = makeShortsService();
    prisma.shortRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'PENDING',
      userId: 'u-other',
      userEmail: 'other@example.com',
    });

    await expect(service.cancelRequest('req-1', 'u1', 'u1@example.com')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.shortRequest.delete).not.toHaveBeenCalled();
  });

  it('rejects cancelling an already PUBLISHED request with BadRequestException', async () => {
    const { service, prisma } = makeShortsService();
    prisma.shortRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'PUBLISHED',
      userId: 'u1',
      userEmail: 'u1@example.com',
    });

    await expect(service.cancelRequest('req-1', 'u1', 'u1@example.com')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.shortRequest.delete).not.toHaveBeenCalled();
  });

  it('deletes the request when owned by userId or userEmail and not published', async () => {
    const { service, prisma } = makeShortsService();
    prisma.shortRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'PENDING',
      userId: 'someone-else-id',
      userEmail: 'U1@Example.com',
    });

    const res = await service.cancelRequest('req-1', 'u1', 'u1@example.com');

    expect(prisma.shortRequest.delete).toHaveBeenCalledWith({ where: { id: 'req-1' } });
    expect(res).toEqual({ deleted: true, id: 'req-1' });
  });
});

describe('ShortsService.completeRequest & ShortsController.completeInternal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects internal/complete when X-Internal-Secret is missing or invalid', async () => {
    const prevWorker = process.env.INTERNAL_WORKER_SECRET;
    const prevAdmin = process.env.ADMIN_API_KEY;
    process.env.INTERNAL_WORKER_SECRET = 'top-secret-worker';
    delete process.env.ADMIN_API_KEY;

    try {
      const { service } = makeShortsService();
      const controller = new ShortsController(service);

      await expect(
        controller.completeInternal(undefined, { requestId: 'r1', youtubeVideoId: 'yt1' }),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        controller.completeInternal('wrong-secret', { requestId: 'r1', youtubeVideoId: 'yt1' }),
      ).rejects.toThrow(UnauthorizedException);
    } finally {
      if (prevWorker === undefined) delete process.env.INTERNAL_WORKER_SECRET;
      else process.env.INTERNAL_WORKER_SECRET = prevWorker;
      if (prevAdmin === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prevAdmin;
    }
  });

  it('upserts Video attributed to source channel, ShortCreation, quota, ShortRequest status, cache & vector', async () => {
    const { service, prisma, cache, videoVector } = makeShortsService(
      {
        'shorts.customChannelId': 'UC_HOST_SHORTS',
        shorts: { uploadCostUnits: 1600, dailyQuotaUnits: 10000 },
      },
      true,
    );

    prisma.shortRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'UPLOADING',
      userId: 'u1',
      userEmail: 'u1@example.com',
      creatorName: 'Arul',
      sourceVideoId: 'src-1',
      sourceVideoTitle: 'Full Sermon',
      sourceChannelId: 'UC_PASTOR',
      sourceChannelName: 'Grace Church',
      sourceChannelThumbnail: 'https://img/pastor.jpg',
      language: 'Tamil',
      category: 'Sermons',
      title: 'Clip Title',
      description: 'Original clip description',
      clipStartTime: 10,
      clipEndTime: 55,
      durationSeconds: 45,
      cropOffsetX: 0.15,
      framingMode: 'portrait9x16',
    });

    const savedVideo = {
      id: 'yt_short_new',
      type: 'SHORT',
      title: 'Clip Title',
      channelId: 'UC_PASTOR',
      channelName: 'Grace Church',
    };
    prisma.video.upsert.mockResolvedValue(savedVideo);
    prisma.shortCreation.upsert.mockResolvedValue({ id: 'sc_new', youtubeVideoId: 'yt_short_new' });
    prisma.shortRequest.update.mockImplementation(async ({ data }: any) => ({
      id: 'req-1',
      ...data,
      sourceVideoId: 'src-1',
      sourceChannelId: 'UC_PASTOR',
      sourceChannelName: 'Grace Church',
      language: 'Tamil',
      title: 'Clip Title',
    }));

    const res = await service.completeRequest({
      requestId: 'req-1',
      youtubeVideoId: 'yt_short_new',
      description: 'Uploaded yt description',
      durationSeconds: 45,
    });

    expect(prisma.channel.upsert).toHaveBeenCalledWith({
      where: { id: 'UC_PASTOR' },
      update: {},
      create: expect.objectContaining({
        id: 'UC_PASTOR',
        name: 'Grace Church',
        thumbnail: 'https://img/pastor.jpg',
        category: 'Sermons',
        language: 'Tamil',
      }),
    });

    expect(prisma.video.upsert).toHaveBeenCalledWith({
      where: { id: 'yt_short_new' },
      update: expect.objectContaining({
        type: 'SHORT',
        channelId: 'UC_PASTOR',
        channelName: 'Grace Church',
        channelThumbnail: 'https://img/pastor.jpg',
        sourceVideoId: 'src-1',
        creatorUserId: 'u1',
        creatorName: 'Arul',
        creatorEmail: 'u1@example.com',
        clipStartTime: 10,
        clipEndTime: 55,
        cropOffsetX: 0.15,
        category: 'Sermons',
        metadata: {
          language: 'Tamil',
          isCustomShort: true,
          hostedChannelId: 'UC_HOST_SHORTS',
        },
      }),
      create: expect.objectContaining({
        id: 'yt_short_new',
        type: 'SHORT',
        channelId: 'UC_PASTOR',
        channelName: 'Grace Church',
        metadata: {
          language: 'Tamil',
          isCustomShort: true,
          hostedChannelId: 'UC_HOST_SHORTS',
        },
      }),
    });

    expect(prisma.shortCreation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { youtubeVideoId: 'yt_short_new' },
      }),
    );
    const expectedDate = new Date().toISOString().split('T')[0];
    expect(prisma.dailyQuotaLog.update).toHaveBeenCalledWith({
      where: { date: expectedDate },
      data: { unitsConsumed: { increment: 1600 } },
    });
    expect(prisma.shortRequest.update).toHaveBeenCalledWith({
      where: { id: 'req-1' },
      data: expect.objectContaining({
        status: 'PUBLISHED',
        publishedYoutubeId: 'yt_short_new',
        errorMessage: null,
      }),
    });
    expect(videoVector?.upsertVideos).toHaveBeenCalledWith([savedVideo]);
    expect(cache.invalidate).toHaveBeenCalledWith('videos', 'channels', 'video-search');
    expect(res.success).toBe(true);
    expect(res.request.status).toBe('PUBLISHED');
  });

  it('throws NotFoundException when ShortRequest is missing and skips double quota on idempotent retry', async () => {
    const { service, prisma } = makeShortsService({
      shorts: { uploadCostUnits: 1600, dailyQuotaUnits: 10000 },
    });

    prisma.shortRequest.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.completeRequest({ requestId: 'missing-req', youtubeVideoId: 'yt1' }),
    ).rejects.toThrow(NotFoundException);

    prisma.shortRequest.findUnique.mockResolvedValueOnce({
      id: 'req-pub',
      status: 'PUBLISHED',
      publishedYoutubeId: 'yt_other',
    });
    await expect(
      service.completeRequest({ requestId: 'req-pub', youtubeVideoId: 'yt1' }),
    ).rejects.toThrow(BadRequestException);

    prisma.shortRequest.findUnique.mockResolvedValueOnce({
      id: 'req-pub',
      status: 'PUBLISHED',
      publishedYoutubeId: 'yt1',
      sourceVideoId: 'src-1',
      sourceChannelId: 'UC_PASTOR',
      sourceChannelName: 'Grace Church',
      title: 'Clip Title',
      clipStartTime: 10,
      clipEndTime: 30,
      durationSeconds: 20,
      cropOffsetX: 0,
    });
    prisma.video.upsert.mockResolvedValue({ id: 'yt1' });
    prisma.shortCreation.upsert.mockResolvedValue({ id: 'sc1', youtubeVideoId: 'yt1' });
    prisma.shortRequest.update.mockResolvedValue({
      id: 'req-pub',
      status: 'PUBLISHED',
      publishedYoutubeId: 'yt1',
      title: 'Clip Title',
    });

    await service.completeRequest({ requestId: 'req-pub', youtubeVideoId: 'yt1' });
    expect(prisma.dailyQuotaLog.update).not.toHaveBeenCalled();
  });
});

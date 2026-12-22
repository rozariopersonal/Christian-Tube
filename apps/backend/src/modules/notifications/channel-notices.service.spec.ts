import { ChannelNoticesService } from './channel-notices.service';

describe('ChannelNoticesService', () => {
  const publishedAt = new Date('2026-12-17T21:00:00Z');
  const notice = {
    id: 'notice-1', kind: 'channel_removed', targetId: 'UC-channel',
    targetName: 'Channel', publishedAt, followers: ['follower'],
    nextAttempt: publishedAt, cursor: '', attempts: 0, retryIds: [],
    batchEnd: '', batchFull: false,
  };

  function setup(cache?: any) {
    const prisma = {
      channel: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
      contentNotice: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      channelRevocation: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn() },
      userPreference: { findUnique: jest.fn() },
      userDeviceToken: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback) => callback(prisma)),
    };
    const messaging = { sendEachForMulticast: jest.fn() };
    const firebase = { getApp: jest.fn(() => ({ messaging: () => messaging })) };
    const config = { get: jest.fn(() => 'alpha') };
    return { prisma, messaging, config, service: new ChannelNoticesService(prisma as any, firebase as any, config as any, cache) };
  }

  it('backs off scheduled idle notice polls without affecting direct processing', async () => {
    jest.useFakeTimers();
    try {
      const { prisma, service } = setup();
      await service.pollChannelNotices();
      jest.advanceTimersByTime(300_000);
      await service.pollChannelNotices();
      jest.advanceTimersByTime(300_000);
      await service.pollChannelNotices();
      expect(prisma.channel.findMany).toHaveBeenCalledTimes(2);
      await service.tick();
      expect(prisma.channel.findMany).toHaveBeenCalledTimes(3);
      await service.pollArticleNotices();
    } finally {
      jest.useRealTimers();
    }
  });

  it('cleans expired notices at most once per day across idle ticks', async () => {
    const { prisma, service } = setup();
    await service.tick();
    await service.tick();
    expect(prisma.contentNotice.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.channel.findMany).toHaveBeenCalledTimes(2);
  });

  it('publishes only active lifecycles with recorded completed sync and usable persisted content', async () => {
    const { prisma, service } = setup();
    const ready = { id: 'UC-1', name: 'One', createdAt: publishedAt };
    prisma.channel.findMany.mockResolvedValue([ready]);
    prisma.channel.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await service.publishReady();
    await service.publishReady();
    const criteria = {
      noticePending: true, isActive: true, syncStatus: 'COMPLETED',
      lastSyncedAt: { not: null },
      videos: { some: { publishedAt: { lte: expect.any(Date) }, duration: { notIn: expect.arrayContaining(['0:00']) } } },
    };
    expect(prisma.channel.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: criteria }));
    expect(prisma.channel.updateMany).toHaveBeenCalledWith({
      where: { ...criteria, id: ready.id, createdAt: ready.createdAt },
      data: { noticePending: false },
    });
    expect(prisma.contentNotice.create).toHaveBeenCalledTimes(1);
    expect(prisma.contentNotice.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      kind: 'channel_added', followers: [], targetId: ready.id, id: expect.any(String),
    }) });
  });

  it('persists a tombstone independently and scopes removal bell items to followers', async () => {
    const { prisma, service } = setup();
    await service.recordRemoval(prisma as any, { id: 'UC-channel', name: 'Channel' }, ['follower']);
    expect(prisma.channelRevocation.upsert).toHaveBeenCalledWith({
      where: { channelId: 'UC-channel' },
      create: { channelId: 'UC-channel', removedAt: expect.any(Date) },
      update: { removedAt: expect.any(Date) },
    });
    expect(prisma.contentNotice.deleteMany).toHaveBeenCalledWith({
      where: { targetId: 'UC-channel', kind: 'channel_added' },
    });
    prisma.contentNotice.findMany.mockResolvedValueOnce([notice]);
    expect(await service.list('follower')).toEqual([{
      schemaVersion: 1, id: 'notice-1', kind: 'channel_removed',
      title: 'Channel removed', body: 'Channel is no longer available.',
      channelId: 'UC-channel', channelName: 'Channel', publishedAt: publishedAt.toISOString(),
    }]);
    expect(prisma.contentNotice.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: [
        { kind: 'channel_added' },
        { kind: 'channel_removed', followers: { has: 'follower' } },
      ] }),
    }));
    await service.revocations();
    expect(prisma.channelRevocation.findMany).toHaveBeenCalledWith({
      select: { channelId: true, removedAt: true }, orderBy: { channelId: 'asc' },
    });
  });

  it('shares an optional trusted channel logo and special title across inbox and push', async () => {
    const { prisma, service, messaging } = setup();
    const added = { ...notice, kind: 'channel_added' };
    const logo = 'https://yt3.googleusercontent.com/channel-logo';
    prisma.contentNotice.findMany.mockResolvedValue([added]);
    prisma.channel.findMany.mockResolvedValueOnce([{ id: added.targetId, thumbnail: logo }]);
    expect(await service.list('reader')).toMatchObject([{
      title: '✨ New channel added', channelThumbnail: logo,
    }]);
    prisma.channel.findMany.mockResolvedValueOnce([{ id: added.targetId, thumbnail: 'https://yt3.googleusercontent.com.example.org/logo' }]);
    expect((await service.list('reader'))[0]).not.toHaveProperty('channelThumbnail');
    prisma.channel.findMany.mockRejectedValueOnce(new Error('optional logo unavailable'));
    expect((await service.list('reader'))[0]).toMatchObject({ title: '✨ New channel added' });
    prisma.channel.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: added.targetId, thumbnail: logo }]);
    prisma.userDeviceToken.findMany.mockResolvedValueOnce([{ id: 'device', token: 'test-token' }]);
    messaging.sendEachForMulticast.mockResolvedValue({ successCount: 1, responses: [{ success: true }] });
    await service.tick();
    expect(messaging.sendEachForMulticast).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ title: '✨ New channel added', channelThumbnail: logo }),
    }));
  });

  it.each([
    ['channel_added', 'ct:christian_tube_alpha', 'christian_tube', true, true],
    ['channel_added', 'ct:christian_tube_alpha', 'christian_tube', false, false],
    ['channel_added', 'ct:christian_tube_beta', 'christian_tube', true, false],
    ['channel_added', 'ct:christian_tube_alpha', 'centum', true, false],
    ['channel_removed', 'ct:christian_tube_alpha', 'christian_tube', true, false],
  ] as const)('uses Android tray only for a selected public Alpha channel: %s %s %s %s',
    async (kind, prefix, instance, selected, native) => {
      const prior = process.env;
      const targetId = 'UCo-7UxMxgj-WCbG1ExLcylg';
      process.env = { ...prior, CACHE_PREFIX: prefix,
        ALPHA_NATIVE_TRAY_CHANNEL_ID: selected ? targetId : 'UC_not_selected' };
      try {
        const { prisma, service, messaging, config } = setup();
        config.get.mockReturnValue(instance);
        prisma.contentNotice.findMany.mockResolvedValueOnce([
          { ...notice, kind, targetId, targetName: 'Times Square Church' },
        ]);
        prisma.userDeviceToken.findMany.mockResolvedValueOnce([{ id: 'device', token: 'test-token' }]);
        messaging.sendEachForMulticast.mockResolvedValue({ successCount: 1, responses: [{ success: true }] });
        await service.tick();
        const request = messaging.sendEachForMulticast.mock.calls[0][0];
        expect(request.data).toMatchObject({ type: 'content_notice', noticeId: notice.id, channelId: targetId });
        if (native) {
          expect(request.data.trayRenderer).toBe('android');
          expect(request.android.notification).toEqual({
            title: '✨ New channel added', body: 'Times Square Church is now available.',
            channelId: 'christian_tube_main_channel', icon: 'ic_stat_christianapp',
            tag: `channel-notice:${notice.id}`,
          });
        } else {
          expect(request.data.trayRenderer).toBeUndefined();
          expect(request.android.notification).toBeUndefined();
        }
      } finally {
        process.env = prior;
      }
    },
  );

  it('fan-outs only to instance followers and retries failed token IDs, not acknowledged devices', async () => {
    const { prisma, service, messaging } = setup();
    prisma.contentNotice.findMany.mockResolvedValueOnce([notice]);
    prisma.userDeviceToken.findMany.mockResolvedValueOnce([
      { id: 'id-1', token: 'ok' }, { id: 'id-2', token: 'retry' }, { id: 'id-3', token: 'invalid' },
    ]);
    messaging.sendEachForMulticast.mockResolvedValueOnce({ successCount: 1, responses: [
      { success: true }, { error: { code: 'messaging/server-unavailable' } },
      { error: { code: 'messaging/registration-token-not-registered' } },
    ] });
    await service.tick();
    expect(prisma.userDeviceToken.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ instanceId: 'alpha', user: { isBlocked: false }, userId: { in: ['follower'] } }),
    }));
    expect(messaging.sendEachForMulticast).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: 'content_notice', schemaVersion: '1', noticeId: notice.id }),
    }));
    expect(prisma.contentNotice.updateMany).toHaveBeenLastCalledWith({
      where: { id: notice.id, nextAttempt: expect.any(Date) },
      data: { attempts: 1, batchEnd: 'id-3', batchFull: false,
        nextAttempt: expect.any(Date), retryIds: ['id-2'] },
    });

    prisma.contentNotice.findMany.mockResolvedValueOnce([{
      ...notice, attempts: 1, batchEnd: 'id-3', retryIds: ['id-2'],
    }]);
    prisma.userDeviceToken.findMany.mockResolvedValueOnce([{ id: 'id-2', token: 'retry' }]);
    messaging.sendEachForMulticast.mockResolvedValueOnce({ successCount: 1, responses: [{ success: true }] });
    await service.tick();
    expect(prisma.userDeviceToken.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { in: ['id-2'] } }),
    }));
    expect(prisma.contentNotice.updateMany).toHaveBeenLastCalledWith({
      where: { id: notice.id, nextAttempt: expect.any(Date) },
      data: { attempts: 0, cursor: 'id-3', retryIds: [], batchEnd: '', batchFull: false, nextAttempt: null },
    });
  });

  it('reconciles the Alpha article outbox through Redis and scopes bell/push to article language', async () => {
    const old = process.env;
    process.env = { ...old, ARTICLE_NOTICES_ENABLED: 'true', CACHE_PREFIX: 'ct:christian_tube_alpha', INSTANCE_ID: 'christian_tube' };
    const redis = { isEnabled: () => true, getPrefix: () => 'ct:christian_tube_alpha',
      evalQueueScript: jest.fn().mockResolvedValue(1) };
    try {
      const { prisma, service, messaging } = setup(redis);
      const article = { ...notice, kind: 'article_added', targetName: 'Article title', targetId: '2026_12_17',
        articleLanguage: 'ta', articleScope: 'ct:christian_tube_alpha', releaseRevision: 'a'.repeat(40) };
      prisma.userPreference.findUnique.mockResolvedValue({ languages: ['ta'] });
      prisma.contentNotice.findMany.mockResolvedValue([article]);
      expect(await service.list('reader')).toMatchObject([{
        kind: 'article_added', body: 'Article title', articleId: article.targetId, language: 'ta',
      }]);
      expect(prisma.contentNotice.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ OR: expect.arrayContaining([
          { kind: 'article_added', articleScope: 'ct:christian_tube_alpha', articleLanguage: { in: ['ta'] } },
        ]) }),
      }));
      prisma.userDeviceToken.findMany.mockResolvedValue([{ id: 'device', token: 'test-token' }]);
      messaging.sendEachForMulticast.mockResolvedValue({ successCount: 1, responses: [{ success: true }] });
      await service.dispatchArticles();
      expect(redis.evalQueueScript).toHaveBeenCalledTimes(2);
      expect(prisma.userDeviceToken.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          user: { isBlocked: false, preference: { is: { languages: { has: 'ta' } } } },
        }),
      }));
      expect(messaging.sendEachForMulticast).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ kind: 'article_added', body: 'Read the latest article in ChristianApp.',
          noticeId: article.id, schemaVersion: '1', articleId: article.targetId, revision: article.releaseRevision }),
      }));
    } finally {
      process.env = old;
    }
  });
  it('reconciles the Alpha audio outbox through Redis and scopes bell/push to audio language', async () => {
    const old = process.env;
    process.env = { ...old, ARTICLE_NOTICES_ENABLED: 'false', AUDIO_NOTICES_ENABLED: 'true', CACHE_PREFIX: 'ct:christian_tube_alpha', INSTANCE_ID: 'christian_tube' };
    const redis = { isEnabled: () => true, getPrefix: () => 'ct:christian_tube_alpha',
      evalQueueScript: jest.fn().mockResolvedValue(1) };
    try {
      const { prisma, service, messaging } = setup(redis);
      const audio = { ...notice, kind: 'audio_added', targetName: 'Audio title', targetId: 'series:track',
        articleLanguage: 'ta', articleScope: 'ct:christian_tube_alpha:audio', releaseRevision: 'a'.repeat(40) };
      prisma.userPreference.findUnique.mockResolvedValue({ languages: ['ta'] });
      prisma.contentNotice.findMany.mockResolvedValue([audio]);
      expect(await service.list('reader')).toMatchObject([{
        kind: 'audio_added', body: 'Audio title', seriesId: 'series', trackId: 'track', language: 'ta',
      }]);
      expect(prisma.contentNotice.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ OR: expect.arrayContaining([
          { kind: 'audio_added', articleScope: 'ct:christian_tube_alpha:audio', articleLanguage: { in: ['ta'] } },
        ]) }),
      }));
      prisma.userDeviceToken.findMany.mockResolvedValue([{ id: 'device', token: 'test-token' }]);
      messaging.sendEachForMulticast.mockResolvedValue({ successCount: 1, responses: [{ success: true }] });
      await service.dispatchArticles();
      expect(redis.evalQueueScript).toHaveBeenCalledTimes(2);
      expect(prisma.userDeviceToken.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          user: { isBlocked: false, preference: { is: { languages: { has: 'ta' } } } },
        }),
      }));
      expect(messaging.sendEachForMulticast).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ kind: 'audio_added', body: 'Audio title',
          noticeId: audio.id, schemaVersion: '1', seriesId: 'series', trackId: 'track', revision: audio.releaseRevision }),
      }));
    } finally {
      process.env = old;
    }
  });
});

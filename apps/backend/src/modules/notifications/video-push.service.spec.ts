import { VideoPushService } from './video-push.service';

function makeVideoPushService(overrides: {
  tokens?: Array<{ token: string }>;
  channelActive?: boolean;
  setNxEx?: boolean;
  sendResponses?: Array<{ success: boolean; error?: { code: string } }>;
  youtubeSyncEnabled?: boolean;
} = {}) {
  const sendEachForMulticast = jest.fn().mockResolvedValue({
    responses: overrides.sendResponses || [{ success: true }],
  });
  const firebaseAdmin = {
    getApp: jest.fn().mockReturnValue({
      messaging: () => ({ sendEachForMulticast }),
    }),
  } as any;

  const prisma = {
    channel: {
      findUnique: jest.fn().mockResolvedValue(
        overrides.channelActive === false ? { isActive: false } : { isActive: true },
      ),
    },
    channelSubscription: {
      findMany: jest.fn().mockResolvedValue([{ channelId: 'UC123' }]),
    },
    video: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    userNotificationRead: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    user: {
      upsert: jest.fn().mockResolvedValue({}),
    },
    userDeviceToken: {
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue(
        overrides.tokens ?? [{ token: 'fcm-tok-1' }],
      ),
    },
  } as any;

  const cache = {
    getPrefix: jest.fn().mockReturnValue('ct:christian_tube'),
    setNxEx: jest.fn().mockResolvedValue(overrides.setNxEx ?? true),
  } as any;

  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'instanceId') return 'christian_tube';
      if (key === 'youtubeSyncEnabled') return overrides.youtubeSyncEnabled ?? true;
      return undefined;
    }),
  } as any;

  const service = new VideoPushService(configService, prisma, firebaseAdmin, cache);
  return { service, prisma, cache, firebaseAdmin, sendEachForMulticast };
}

describe('VideoPushService', () => {
  const baseVideo = {
    id: 'vid123',
    title: 'Sunday Sermon',
    channelId: 'UC123',
    channelName: 'Grace Church',
    channelThumbnail: 'https://yt3.ggpht.com/ch.jpg',
    thumbnail: 'https://img.youtube.com/vi/vid123/hqdefault.jpg',
    duration: '42:10',
    publishedAt: new Date(),
    type: 'VIDEO',
    mediaKind: 'VIDEO',
  };

  it('sends data-only high-priority payload with rich metadata to subscribed Android tokens', async () => {
    const { service, sendEachForMulticast } = makeVideoPushService();
    await service.notifyNewVideoIfEligible(baseVideo);

    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    const msg = sendEachForMulticast.mock.calls[0][0];
    expect(msg.tokens).toEqual(['fcm-tok-1']);
    expect(msg.notification).toBeUndefined();
    expect(msg.data.type).toBe('new_video');
    expect(msg.data.channelName).toBe('Grace Church');
    expect(msg.data.title).toBe('Sunday Sermon');
    expect(msg.data.duration).toBe('42:10');
    expect(msg.data.channelThumbnail).toBe('https://yt3.ggpht.com/ch.jpg');
    expect(msg.data.route).toBe('/watch/vid123');
    expect(msg.data.thumbnail).toBe('https://img.youtube.com/vi/vid123/hqdefault.jpg');
    expect(msg.android.priority).toBe('high');
  });

  it('routes SHORT videos to /shorts?id=<videoId>', async () => {
    const { service, sendEachForMulticast } = makeVideoPushService();
    await service.notifyNewVideoIfEligible({
      ...baseVideo,
      id: 'short1',
      type: 'SHORT',
      mediaKind: 'SHORT',
    });

    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    expect(sendEachForMulticast.mock.calls[0][0].data.route).toBe('/shorts?id=short1');
  });

  it('skips fullSync backfills and videos older than 48h', async () => {
    const { service, sendEachForMulticast } = makeVideoPushService();
    await service.notifyNewVideoIfEligible(baseVideo, { fullSync: true });
    await service.notifyNewVideoIfEligible({
      ...baseVideo,
      publishedAt: new Date(Date.now() - 49 * 3600 * 1000),
    });

    expect(sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('skips when Redis dedup lock is already held', async () => {
    const { service, sendEachForMulticast } = makeVideoPushService({ setNxEx: false });
    await service.notifyNewVideoIfEligible(baseVideo);

    expect(sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('chunks >500 tokens and prunes dead tokens', async () => {
    const tokens = Array.from({ length: 502 }, (_, i) => ({ token: `tok-${i}` }));
    const { service, prisma, sendEachForMulticast } = makeVideoPushService({
      tokens,
      sendResponses: [
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: true },
      ],
    });

    await service.notifyNewVideoIfEligible(baseVideo);

    expect(sendEachForMulticast).toHaveBeenCalledTimes(2);
    expect(sendEachForMulticast.mock.calls[0][0].tokens).toHaveLength(500);
    expect(sendEachForMulticast.mock.calls[1][0].tokens).toHaveLength(2);
    expect(prisma.userDeviceToken.deleteMany).toHaveBeenCalledWith({
      where: { token: { in: ['tok-0', 'tok-500'] } },
    });
  });

  it('registers and unregisters Android device tokens', async () => {
    const { service, prisma } = makeVideoPushService();
    await service.registerDeviceToken(
      { userId: 'u1', email: 'u1@test.com' },
      { token: 'fcm-abc', platform: 'android', instanceId: 'christian_tube' },
    );
    expect(prisma.userDeviceToken.upsert).toHaveBeenCalled();

    await service.unregisterDeviceToken('u1', 'fcm-abc');
    expect(prisma.userDeviceToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', token: 'fcm-abc' },
    });

    expect(await service.registerDeviceToken({ userId: 'u1' }, { token: '  ' })).toEqual({
      status: 'ignored',
    });
    expect(await service.unregisterDeviceToken('u1', '  ')).toEqual({
      status: 'ignored',
    });
  });

  it('skips when sync disabled, channel inactive, or burst limit exceeded', async () => {
    const disabled = makeVideoPushService({ youtubeSyncEnabled: false });
    await disabled.service.notifyNewVideoIfEligible(baseVideo);
    expect(disabled.sendEachForMulticast).not.toHaveBeenCalled();

    const inactive = makeVideoPushService({ channelActive: false });
    await inactive.service.notifyNewVideoIfEligible(baseVideo);
    expect(inactive.sendEachForMulticast).not.toHaveBeenCalled();

    const burst = makeVideoPushService();
    for (let i = 0; i < 6; i++) {
      await burst.service.notifyNewVideoIfEligible({ ...baseVideo, id: `vid-${i}` });
    }
    expect(burst.sendEachForMulticast).toHaveBeenCalledTimes(5);
  });

  it('retries only temporarily rejected tokens and prunes invalid tokens', async () => {
    jest.useFakeTimers();
    try {
      const { service, prisma, sendEachForMulticast } = makeVideoPushService({
        tokens: ['accepted', 'temporary', 'invalid', 'quota'].map((token) => ({ token })),
      });
      sendEachForMulticast
        .mockResolvedValueOnce({
          responses: [
            { success: true },
            { success: false, error: { code: 'messaging/server-unavailable' } },
            { success: false, error: { code: 'messaging/registration-token-not-registered' } },
            { success: false, error: { code: 'messaging/message-rate-exceeded' } },
          ],
        })
        .mockResolvedValueOnce({ responses: [{ success: true }] });

      const send = service.notifyNewVideoIfEligible(baseVideo);
      await jest.advanceTimersByTimeAsync(9_999);
      expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
      await jest.runAllTimersAsync();
      await send;

      expect(sendEachForMulticast).toHaveBeenCalledTimes(2);
      const [first, second] = sendEachForMulticast.mock.calls.map(([message]) => message);
      expect(second).toEqual({ ...first, tokens: ['temporary'] });
      expect(prisma.userDeviceToken.deleteMany).toHaveBeenCalledWith({
        where: { token: { in: ['invalid'] } },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('backs off and retries an explicit temporary batch error only once', async () => {
    jest.useFakeTimers();
    try {
      const { service, sendEachForMulticast } = makeVideoPushService();
      sendEachForMulticast.mockRejectedValue({ code: 'messaging/internal-error' });

      const send = service.notifyNewVideoIfEligible(baseVideo);
      await jest.runAllTimersAsync();
      await send;

      expect(sendEachForMulticast).toHaveBeenCalledTimes(2);
      expect(sendEachForMulticast.mock.calls[1][0]).toEqual(
        sendEachForMulticast.mock.calls[0][0],
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('logs warning and continues when sendEachForMulticast throws', async () => {
    const { service, sendEachForMulticast } = makeVideoPushService();
    sendEachForMulticast.mockRejectedValueOnce(new Error('network timeout'));
    await expect(service.notifyNewVideoIfEligible(baseVideo)).resolves.toBeUndefined();
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
  });

  it('skips when firebase admin is unconfigured or no subscribed tokens exist', async () => {
    const unconfigured = makeVideoPushService();
    unconfigured.firebaseAdmin.getApp.mockReturnValue(null);
    await unconfigured.service.notifyNewVideoIfEligible(baseVideo);
    expect(unconfigured.sendEachForMulticast).not.toHaveBeenCalled();

    const noTokens = makeVideoPushService({ tokens: [] });
    await noTokens.service.notifyNewVideoIfEligible(baseVideo);
    expect(noTokens.sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('returns recent followed-channel notifications with read state and marks them read', async () => {
    const { service, prisma } = makeVideoPushService();
    prisma.video.findMany.mockResolvedValue([
      {
        id: 'v1',
        title: 'Sermon 1',
        thumbnail: 'https://img/1.jpg',
        duration: '15:00',
        publishedAt: new Date('2026-12-16T08:00:00Z'),
        type: 'VIDEO',
        mediaKind: 'VIDEO',
        channelId: 'UC123',
        channelName: 'Grace Church',
        channelThumbnail: 'https://img/ch.jpg',
      },
      {
        id: 's1',
        title: 'Short 1',
        thumbnail: 'https://img/s1.jpg',
        duration: '0:45',
        publishedAt: new Date('2026-12-16T07:00:00Z'),
        type: 'SHORT',
        mediaKind: 'SHORT',
        channelId: 'UC123',
        channelName: 'Grace Church',
        channelThumbnail: null,
      },
    ]);
    prisma.userNotificationRead.findMany.mockResolvedValue([{ videoId: 's1' }]);

    const res = await service.getUserNotifications('u1', 20);
    expect(res.unreadCount).toBe(1);
    expect(res.items[0]).toMatchObject({
      videoId: 'v1',
      route: '/watch/v1',
      duration: '15:00',
      isRead: false,
    });
    expect(res.items[1]).toMatchObject({
      videoId: 's1',
      route: '/shorts?id=s1',
      isRead: true,
    });

    await service.markNotificationsRead('u1', { videoId: 'v1' });
    expect(prisma.userNotificationRead.upsert).toHaveBeenCalled();

    await service.markNotificationsRead('u1', { markAll: true });
    expect(prisma.userNotificationRead.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', videoId: 'v1' }],
      skipDuplicates: true,
    });

    prisma.channelSubscription.findMany.mockResolvedValueOnce([]);
    await expect(service.getUserNotifications('u1')).resolves.toEqual({
      items: [],
      unreadCount: 0,
    });
  });
});

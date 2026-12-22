import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ChannelsService } from './channels.service';

function makeService(cache?: { getOrSet: jest.Mock; invalidate: jest.Mock }) {
  const prisma = {
    channel: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    channelRequest: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    videoRequest: {
      count: jest.fn().mockResolvedValue(0),
    },
    channelSubscription: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    user: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
    },
    video: {
      deleteMany: jest.fn(),
    },
  };
  const configService = { get: jest.fn((key: string) => undefined) };
  const syncService = {
    syncChannel: jest.fn().mockResolvedValue(undefined),
    subscribeChannelToWebSub: jest.fn().mockResolvedValue(undefined),
  };
  const push = {
    notifyAdminRequest: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ChannelsService(
    prisma as any,
    configService as any,
    syncService as any,
    cache as any,
    undefined,
    push as any,
  );
  return { service, prisma, configService, syncService, cache, push };
}

function subscriptionRow(userId: string, channelId: string) {
  return {
    id: 'sub_1',
    userId,
    channelId,
    createdAt: new Date('2026-01-01'),
    channel: {
      id: channelId,
      name: `Channel ${channelId}`,
      description: null,
      thumbnail: `thumb-${channelId}`,
      subscriberCount: '100',
      isActive: true,
      _count: { videos: 7 },
    },
  };
}

describe('ChannelsService subscriptions', () => {
  describe('listSubscriptions', () => {
    it('returns the user channel ids and hydrated channel rows', async () => {
      const { service, prisma } = makeService();
      prisma.channelSubscription.findMany.mockResolvedValue([
        subscriptionRow('u1', 'c1'),
        subscriptionRow('u1', 'c2'),
      ]);

      const out = await service.listSubscriptions('u1');

      expect(prisma.channelSubscription.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1', isActive: true },
          include: {
            channel: { include: { _count: { select: { videos: true } } } },
          },
          orderBy: { createdAt: 'desc' },
        }),
      );
      expect(out.channelIds).toEqual(['c1', 'c2']);
      expect(out.channels).toHaveLength(2);
      expect(out.channels[0]).toMatchObject({
        id: 'c1',
        name: 'Channel c1',
        videoCount: 7,
        isSubscribed: true,
      });
    });

    it('returns empty lists when the user has no subscriptions', async () => {
      const { service, prisma } = makeService();
      prisma.channelSubscription.findMany.mockResolvedValue([]);

      const out = await service.listSubscriptions('u1');

      expect(out).toEqual({ channelIds: [], channels: [] });
    });
  });

  describe('subscribe', () => {
    it('ensures the user exists and upserts the subscription', async () => {
      const { service, prisma } = makeService();
      prisma.channel.findUnique.mockResolvedValue({ id: 'c1', name: 'Channel c1' });
      prisma.user.upsert.mockResolvedValue({ id: 'u1', email: 'u@example.com' });
      prisma.channelSubscription.upsert.mockResolvedValue({
        id: 'sub_1',
        userId: 'u1',
        channelId: 'c1',
      });

      const out = await service.subscribe({ userId: 'u1', email: 'u@example.com' }, 'c1');

      expect(prisma.channel.findUnique).toHaveBeenCalledWith({ where: { id: 'c1' } });
      expect(prisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          create: expect.objectContaining({ id: 'u1', email: 'u@example.com' }),
        }),
      );
      expect(prisma.channelSubscription.upsert).toHaveBeenCalledWith({
        where: { userId_channelId: { userId: 'u1', channelId: 'c1' } },
        update: expect.objectContaining({ isActive: true, clientUpdatedAt: expect.any(Date) }),
        create: expect.objectContaining({ userId: 'u1', channelId: 'c1', isActive: true, clientUpdatedAt: expect.any(Date) }),
      });
      expect(out).toMatchObject({ status: 'subscribed', channelId: 'c1' });
    });

    it('rejects creating a user when email is missing instead of synthesizing a guest email', async () => {
      const { service, prisma } = makeService();
      prisma.channel.findUnique.mockResolvedValue({ id: 'c1' });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.subscribe({ userId: 'u_no_email', email: null }, 'c1'),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.user.upsert).not.toHaveBeenCalled();
      expect(prisma.channelSubscription.upsert).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the channel does not exist', async () => {
      const { service, prisma } = makeService();
      prisma.channel.findUnique.mockResolvedValue(null);

      await expect(
        service.subscribe({ userId: 'u1', email: 'u@example.com' }, 'missing'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.channelSubscription.upsert).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribe', () => {
    it('tombstones the user+channel subscription row with LWW timestamp', async () => {
      const { service, prisma } = makeService();
      prisma.channelSubscription.updateMany.mockResolvedValue({ count: 1 });

      const out = await service.unsubscribe('u1', 'c1');

      expect(prisma.channelSubscription.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', channelId: 'c1', clientUpdatedAt: { lte: expect.any(Date) } },
        data: { isActive: false, clientUpdatedAt: expect.any(Date) },
      });
      expect(out).toMatchObject({ status: 'unsubscribed', channelId: 'c1' });
    });

    it('is idempotent when the subscription does not exist', async () => {
      const { service, prisma } = makeService();
      prisma.channelSubscription.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.unsubscribe('u1', 'c1')).resolves.toMatchObject({
        status: 'unsubscribed',
        channelId: 'c1',
      });
    });
  });

  describe('Direct DB subscription reads (no stale 24h Redis cache)', () => {
    it('reads active subscriptions directly from Postgres', async () => {
      const cache = {
        getOrSet: jest.fn(),
        invalidate: jest.fn().mockResolvedValue(undefined),
      };
      const { service, prisma } = makeService(cache);
      prisma.channelSubscription.findMany.mockResolvedValue([subscriptionRow('u1', 'c1')]);

      const out = await service.listSubscriptions('u1');
      expect(out.channelIds).toEqual(['c1']);
      expect(cache.getOrSet).not.toHaveBeenCalled();
    });
  });
});

describe('ChannelsService channel requests & search', () => {
  describe('createRequest', () => {
    it('rejects empty channelUrl with BadRequestException', async () => {
      const { service } = makeService();
      await expect(service.createRequest({ channelUrl: '   ' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects when channel already exists in the platform', async () => {
      const { service, prisma } = makeService();
      prisma.channel.findFirst.mockResolvedValue({ id: 'UC1234567890123456789012', name: 'Grace TV' });

      await expect(
        service.createRequest({
          channelUrl: 'https://www.youtube.com/channel/UC1234567890123456789012/videos',
          channelName: 'Grace TV',
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.channelRequest.create).not.toHaveBeenCalled();
    });

    it('rejects duplicate pending request after URL normalization', async () => {
      const { service, prisma } = makeService();
      jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue(null);
      prisma.channelRequest.findFirst.mockResolvedValue({ id: 'req_existing' });

      await expect(
        service.createRequest({
          channelUrl: 'https://m.youtube.com/@GraceFellowship/videos',
          channelName: 'Grace Fellowship',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects @handle when resolved UC channel ID already exists in platform', async () => {
      const { service, prisma } = makeService();
      jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue({
        id: 'UC1234567890123456789012',
        name: 'Grace Fellowship',
        thumbnail: null,
        description: null,
        subscriberCount: null,
      });
      prisma.channel.findFirst.mockResolvedValue({
        id: 'UC1234567890123456789012',
        name: 'Grace Fellowship',
      });

      await expect(
        service.createRequest({ channelUrl: 'https://youtube.com/@GraceFellowship' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.channel.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: {
              in: expect.arrayContaining(['@GraceFellowship', 'UC1234567890123456789012']),
            },
          },
        }),
      );
    });

    it('stores normalized channelUrl, channelName, notes, and submittedBy', async () => {
      const { service, prisma, push } = makeService();
      jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue(null);
      prisma.channelRequest.create.mockImplementation(async ({ data }: any) => ({
        id: 'req_1',
        ...data,
      }));
      push.notifyAdminRequest.mockRejectedValueOnce(new Error('fcm down'));

      const created = await service.createRequest({
        channelUrl: 'https://www.youtube.com/@GraceFellowship/featured',
        channelName: 'Grace Fellowship',
        notes: 'Great Sunday sermons',
        submittedBy: 'user@example.com',
      });

      expect(created).toMatchObject({
        channelUrl: '@GraceFellowship',
        channelName: 'Grace Fellowship',
        notes: 'Great Sunday sermons',
        submittedBy: 'user@example.com',
        status: 'PENDING',
      });
      expect(push.notifyAdminRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'channel',
          requestId: 'req_1',
          title: 'Grace Fellowship',
        }),
      );
    });

    it('getPendingRequestsSummary returns pending counts for channels and videos', async () => {
      const { service, prisma } = makeService();
      prisma.channelRequest.count.mockResolvedValueOnce(2);
      prisma.videoRequest.count.mockResolvedValueOnce(4);

      const summary = await service.getPendingRequestsSummary();
      expect(summary).toEqual({
        channelRequests: 2,
        videoRequests: 4,
        total: 6,
      });
    });
  });

  describe('approveRequest & rejectRequest', () => {
    it('passes channelName (never notes) to addChannel on approve', async () => {
      const { service, prisma } = makeService();
      prisma.channelRequest.findUnique.mockResolvedValue({
        id: 'req_1',
        channelUrl: '@GraceFellowship',
        channelName: 'Grace Fellowship',
        notes: 'User reason that must not become the title',
        status: 'PENDING',
      });
      const addSpy = jest.spyOn(service, 'addChannel').mockResolvedValue({
        status: 'success',
        message: 'ok',
        channel: { id: 'UC_grace', name: 'Grace Fellowship' } as any,
      });
      prisma.channelRequest.update.mockResolvedValue({
        id: 'req_1',
        status: 'APPROVED',
      });

      const res = await service.approveRequest('req_1', 'admin@example.com');

      expect(addSpy).toHaveBeenCalledWith({
        channelUrl: '@GraceFellowship',
        name: 'Grace Fellowship',
        adminEmail: 'admin@example.com',
      });
      expect(res.status).toBe('success');
    });

    it('rejects approving or rejecting a non-PENDING request with ConflictException', async () => {
      const { service, prisma } = makeService();
      prisma.channelRequest.findUnique.mockResolvedValue({
        id: 'req_done',
        channelUrl: '@Done',
        status: 'APPROVED',
      });

      await expect(service.approveRequest('req_done')).rejects.toThrow(ConflictException);
      await expect(service.rejectRequest('req_done', 'nope')).rejects.toThrow(ConflictException);
    });
  });

  describe('searchYouTube', () => {
    it('returns empty array for queries shorter than 2 characters', async () => {
      const { service } = makeService();
      await expect(service.searchYouTube('a')).resolves.toEqual([]);
      await expect(service.searchYouTube('   ')).resolves.toEqual([]);
    });

    it('tags remote results with fresh isExisting from Postgres even when cached', async () => {
      const cache = {
        getOrSet: jest.fn(async (_ns: string, _key: string, _ttl: number, fn: () => Promise<any>) => [
          { id: 'UC_existing', name: 'Existing Channel', handle: '@existing' },
          { id: 'UC_new', name: 'New Channel', handle: '@new' },
        ]),
        invalidate: jest.fn(),
      };
      const { service, prisma } = makeService(cache);
      prisma.channel.findMany
        .mockResolvedValueOnce([{ id: 'UC_existing' }]) // existing check
        .mockResolvedValueOnce([]); // local search

      const results = await service.searchYouTube('channel');

      expect(results).toHaveLength(2);
      expect(results[0]).toMatchObject({ id: 'UC_existing', isExisting: true });
      expect(results[1]).toMatchObject({ id: 'UC_new', isExisting: false });
    });
  });
});
describe('channel notice lifecycle wiring', () => {
  it('tombstones explicit removal in the same transaction and preserves curated videos', async () => {
    const channel = { id: 'UC-one', name: 'One' };
    const tx = {
      video: {
        updateMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([{ id: 'non-curated' }]),
        deleteMany: jest.fn(),
      },
      audioTrack: { deleteMany: jest.fn() },
      audioSeries: { deleteMany: jest.fn() },
      channelSubscription: { findMany: jest.fn().mockResolvedValue([{ userId: 'follower' }]) },
      channel: { delete: jest.fn().mockResolvedValue(channel) },
    };
    const prisma = { $transaction: jest.fn(async (callback) => callback(tx)) };
    const cache = { invalidate: jest.fn() };
    const notices = { recordRemoval: jest.fn() };
    const service = new ChannelsService(
      prisma as any, {} as any, {} as any, cache as any, undefined, undefined, notices as any,
    );

    expect(await service.removeChannel(channel.id)).toEqual(expect.objectContaining({ channel }));
    expect(tx.video.updateMany).toHaveBeenCalledWith({
      where: { channelId: channel.id, OR: [{ groupId: { not: null } }, { curatedAt: { not: null } }] },
      data: { channelId: null },
    });
    expect(tx.channelSubscription.findMany.mock.invocationCallOrder[0])
      .toBeLessThan(tx.channel.delete.mock.invocationCallOrder[0]);
    expect(notices.recordRemoval).toHaveBeenCalledWith(tx, channel, ['follower']);
    expect(cache.invalidate).toHaveBeenCalledWith('channels', 'videos', 'video-search', 'audio', 'groups', 'audio-catalog');
  });
});

describe('Channel language metadata', () => {
  it('normalizes existing scalar and explicit multilingual records without changing catalog counts', async () => {
    const { service, prisma } = makeService();
    const records = [
      { id: 'legacy', language: 'Tamil', languages: [], _count: { videos: 7 } },
      { id: 'mixed', language: 'English', languages: ['ta', 'en', 'ta'], _count: { videos: 14 } },
      { id: 'unknown', language: 'unknown', languages: [], _count: { videos: 9 } },
    ];
    prisma.channel.findMany.mockResolvedValue(records);
    const expected = [
      expect.objectContaining({ id: 'legacy', language: 'Tamil', languages: ['ta'], videoCount: 7 }),
      expect.objectContaining({ id: 'mixed', language: 'English', languages: ['ta', 'en'], videoCount: 14 }),
      expect.objectContaining({ id: 'unknown', language: 'unknown', languages: [], videoCount: 9 }),
    ];
    await expect(service.findAll()).resolves.toEqual(expected);
    await expect(service.findAllAdmin()).resolves.toEqual(expected);
    prisma.channel.findUnique.mockResolvedValue(records[1]);
    await expect(service.findOne('mixed')).resolves.toEqual(expected[1]);
    prisma.channelSubscription.findMany.mockResolvedValue([{ channelId: 'mixed', channel: records[1] }]);
    await expect(service.listSubscriptions('u1')).resolves.toMatchObject({ channels: expected.slice(1, 2) });
  });

  it('stores deliberate languages, dedupes aliases, and supports clearing the classification', async () => {
    const cache = { getOrSet: jest.fn(), invalidate: jest.fn() };
    const { service, prisma } = makeService(cache);
    prisma.channel.update.mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
    await expect(service.setChannelLanguages('c1', [' தமிழ் ', 'EN-us', 'Tamil', 'Français'])).resolves.toEqual({
      status: 'success',
      channel: { id: 'c1', language: 'Tamil', languages: ['ta', 'en', 'fr'] },
    });
    expect(prisma.channel.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { language: 'Tamil', languages: ['ta', 'en', 'fr'] },
    });
    await expect(service.setChannelLanguages('c1', [])).resolves.toMatchObject({
      channel: { language: null, languages: [] },
    });
    expect(cache.invalidate).toHaveBeenCalledWith('channels');
  });

  it.each(['English', null, ['not-a-language'], ['All'], ['und'], [5], Array(31).fill('en')].map(
    (value) => [value],
  ))('rejects invalid explicit language input before saving', async (value) => {
    const { service, prisma } = makeService();
    await expect(service.setChannelLanguages('c1', value)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.channel.update).not.toHaveBeenCalled();
  });

  it('does not overwrite prior classifications when an add/upsert omits language', async () => {
    const { service, prisma } = makeService();
    jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue({
      id: 'UC1234567890123456789012', name: 'Channel', thumbnail: null, description: null, subscriberCount: null,
    });
    prisma.channel.upsert.mockResolvedValue({ id: 'c1', language: 'Tamil', languages: ['ta', 'en'] });
    await expect(service.addChannel({ channelUrl: 'c1' })).resolves.toMatchObject({
      channel: { language: 'Tamil', languages: ['ta', 'en'] },
    });
    const args = prisma.channel.upsert.mock.calls[0][0];
    expect(args.update).not.toHaveProperty('language');
    expect(args.update).not.toHaveProperty('languages');
    expect(args.create).not.toHaveProperty('language');
    expect(args.create).not.toHaveProperty('languages');
    await service.addChannel({ channelUrl: 'c1', language: 'French' });
    expect(prisma.channel.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      update: expect.objectContaining({ language: 'French', languages: ['fr'] }),
      create: expect.objectContaining({ language: 'French', languages: ['fr'] }),
    }));
    await service.addChannel({ channelUrl: 'c1', languages: ['日本語', 'ko'] });
    expect(prisma.channel.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      update: expect.objectContaining({ language: 'Japanese', languages: ['ja', 'ko'] }),
      create: expect.objectContaining({ language: 'Japanese', languages: ['ja', 'ko'] }),
    }));
  });

  it.each([null, { id: '@unresolved', name: 'Channel', thumbnail: null, description: null, subscriberCount: null }])(
    'rejects an unresolved channel before creating a record', async (resolved) => {
      const { service, prisma, syncService } = makeService();
      jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue(resolved);
      await expect(service.addChannel({ channelUrl: 'https://youtu.be/abcdefghijk' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.channel.upsert).not.toHaveBeenCalled();
      expect(syncService.syncChannel).not.toHaveBeenCalled();
      expect(syncService.subscribeChannelToWebSub).not.toHaveBeenCalled();
    },
  );

  it('accepts a canonical channel ID when resolution is unavailable', async () => {
    const { service, prisma, syncService } = makeService();
    const id = 'UC1234567890123456789012';
    jest.spyOn(service, 'resolveChannelInfo').mockResolvedValue(null);
    prisma.channel.upsert.mockResolvedValue({ id });
    await expect(service.addChannel({ channelUrl: id })).resolves.toMatchObject({ channel: { id } });
    expect(syncService.subscribeChannelToWebSub).toHaveBeenCalledWith(id);
  });
});

import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
  describe('account removal', () => {
    it('excludes the account from legacy sync in the same transaction as deletion', async () => {
      const tx = {
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
        legacyUserSyncExclusion: { upsert: jest.fn().mockResolvedValue({}) },
        userPlayback: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
        user: { delete: jest.fn().mockResolvedValue({}) },
      };
      const db: any = {
        user: { findUnique: jest.fn().mockResolvedValue({ id: 'u', email: 'u@example.org' }) },
        $transaction: jest.fn(fn => fn(tx)),
      };
      const instance = new UsersService(db, {} as any);
      await expect(instance.removeUser('u', 'admin')).resolves.toEqual({ status: 'success', id: 'u' });
      expect(tx.$queryRawUnsafe).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(724193862)::text');
      expect(tx.legacyUserSyncExclusion.upsert).toHaveBeenCalledWith({
        where: { userId: 'u' }, create: { userId: 'u' }, update: {},
      });
      expect(tx.userPlayback.deleteMany).toHaveBeenCalledWith({
        where: { OR: [{ userId: 'u' }, { userEmail: 'u@example.org' }] },
      });
      expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'u' } });
    });
  });
  let service: UsersService;
  let prisma: any;
  let configService: any;

  beforeEach(() => {
    prisma = {
      user: {
        upsert: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      userPreference: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
      },
      channelSubscription: {
        findMany: jest.fn(),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
      userWatchItem: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        createMany: jest.fn(),
        updateMany: jest.fn(),
      },
      video: {
        findMany: jest.fn(),
      },
      userPlayback: {
        findFirst: jest.fn(),
        update: jest.fn(),
        upsert: jest.fn(),
      },
    };
    configService = {
      get: jest.fn().mockReturnValue(['admin@example.com']),
    };
    service = new UsersService(prisma, configService);
  });

  describe('article collections', () => {
    it('reads only the authenticated account slice', async () => {
      prisma.userWatchItem.findMany.mockResolvedValue([
        { itemId: 'en:a', payloadJson: '{"favourite":true}' },
        { itemId: 'ta:b', payloadJson: null },
      ]);
      await expect(service.getArticleCollections('u1')).resolves.toEqual([
        { key: 'en:a', state: { favourite: true } }, { key: 'ta:b', state: {} },
      ]);
      expect(prisma.userWatchItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: 'u1', itemType: 'article_collection' },
      }));
    });

    it('locks and merges updates in a transaction', async () => {
      const tx = {
        $queryRaw: jest.fn(),
        userWatchItem: {
          findUnique: jest.fn().mockResolvedValue({ payloadJson: '{"completed":true}' }),
          upsert: jest.fn(),
        },
      };
      prisma.user.upsert.mockResolvedValue({ id: 'u1' });
      prisma.$transaction = jest.fn((fn) => fn(tx));
      const event = { key: 'en:a', kind: 'favourite', value: true, at: 100 };
      await expect(service.updateArticleCollection('u1', 'u1@example.com', event))
        .resolves.toEqual({ key: 'en:a', state: { completed: true, favourite: true, favouriteAt: 100 } });
      expect(tx.$queryRaw).toHaveBeenCalled();
      expect(tx.userWatchItem.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId_itemType_itemId: { userId: 'u1', itemType: 'article_collection', itemId: 'en:a' } },
      }));
    });

    it('rejects invalid events before writing', async () => {
      await expect(service.updateArticleCollection('u1', 'u1@example.com', {})).rejects.toThrow(BadRequestException);
      expect(prisma.user.upsert).not.toHaveBeenCalled();
    });
  });

  it('avoids loading preferences when ensuring a user for watch writes', async () => {
    prisma.user.upsert.mockResolvedValue({ id: 'u1' });
    await service.upsertWatchItemsBatch('u1', 'u1@example.com', []);
    expect(prisma.user.upsert.mock.calls[0][0]).not.toHaveProperty('include');
  });
  describe('syncUser', () => {
    it('upserts user and returns preference inclusion', async () => {
      const mockUser = {
        id: 'u1',
        email: 'user@example.com',
        displayName: 'Test User',
        role: 'USER',
        preference: {
          languages: ['en', 'ta'],
          hasCompletedOnboarding: true,
        },
      };
      prisma.user.upsert.mockResolvedValue(mockUser);

      const res = await service.syncUser({
        id: 'u1',
        email: 'user@example.com',
        displayName: 'Test User',
      });

      expect(prisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          include: { preference: true },
        }),
      );
      expect(res).toEqual(mockUser);
    });

    it('rejects creating a new user when email is missing or empty', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.syncUser({
          id: 'u-no-email',
          email: '   ',
          displayName: 'No Email',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.user.upsert).not.toHaveBeenCalled();
    });
  });

  describe('getPreferences', () => {
    it('returns existing preferences if found', async () => {
      const mockPref = {
        userId: 'u1',
        languages: ['en', 'ta'],
        hasCompletedOnboarding: true,
      };
      prisma.userPreference.findUnique.mockResolvedValue(mockPref);

      const res = await service.getPreferences('u1');
      expect(res).toEqual(mockPref);
      expect(prisma.userPreference.create).not.toHaveBeenCalled();
    });

    it('ensures user and creates default preferences if none found and email is provided', async () => {
      prisma.userPreference.findUnique.mockResolvedValue(null);
      prisma.user.upsert.mockResolvedValue({ id: 'u1', email: 'u1@example.com' });
      const defaultPref = {
        userId: 'u1',
        languages: ['en'],
        hasCompletedOnboarding: false,
      };
      prisma.userPreference.create.mockResolvedValue(defaultPref);

      const res = await service.getPreferences('u1', 'u1@example.com');
      expect(prisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
        }),
      );
      expect(prisma.userPreference.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'u1',
            languages: ['en'],
            primaryBibleVersionId: 'NASB',
            defaultPage: 'feed',
            hasCompletedOnboarding: false,
          }),
        }),
      );
      const createData = prisma.userPreference.create.mock.calls[0][0].data;
      expect(createData.videoChannelIds).toEqual([]);
      expect(createData.shortsChannelIds).toEqual([]);
      expect(createData.bibleVersionIds).toEqual([]);
      expect(createData.dailyReminderEnabled).toBe(false);
      expect(createData.dailyReminderTime).toBe('07:00');
      expect(res).toEqual(defaultPref);
    });

    it('returns default preferences without FK insert when email is absent and user does not exist', async () => {
      prisma.userPreference.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue(null);

      const res = await service.getPreferences('u-missing');
      expect(prisma.userPreference.create).not.toHaveBeenCalled();
      expect(res).toEqual(
        expect.objectContaining({
          userId: 'u-missing',
          languages: ['en'],
          primaryBibleVersionId: 'NASB',
          defaultPage: 'feed',
          hasCompletedOnboarding: false,
        }),
      );
    });
  });

  describe('savePreferences', () => {
    it('upserts preferences without clobbering channel subscriptions', async () => {
      const savedPref = {
        userId: 'u1',
        languages: ['en', 'ta'],
        primaryBibleVersionId: 'TAOBVSI',
        lockScreenWordFeedEnabled: true,
        lockScreenRefreshIntervalMinutes: 30,
        hasCompletedOnboarding: true,
      };
      prisma.userPreference.upsert.mockResolvedValue(savedPref);
      prisma.channelSubscription.upsert.mockResolvedValue({ id: 'sub1' });

      const res = await service.savePreferences(
        'u1',
        {
          languages: ['en', 'ta'],
          primaryBibleVersionId: 'TAOBVSI',
          lockScreenWordFeedEnabled: true,
          lockScreenRefreshIntervalMinutes: 30,
          hasCompletedOnboarding: true,
        },
        'u1@example.com',
      );

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1' },
          update: expect.objectContaining({
            lockScreenWordFeedEnabled: true,
            lockScreenRefreshIntervalMinutes: 30,
          }),
        }),
      );
      const upsertCreate = prisma.userPreference.upsert.mock.calls[0][0].create;
      expect(upsertCreate.videoChannelIds).toEqual([]);
      expect(upsertCreate.shortsChannelIds).toEqual([]);
      expect(upsertCreate.bibleVersionIds).toEqual([]);
      expect(upsertCreate.dailyReminderEnabled).toBe(false);
      expect(upsertCreate.dailyReminderTime).toBe('07:00');
      expect(prisma.channelSubscription.upsert).not.toHaveBeenCalled();
      expect(prisma.channelSubscription.deleteMany).not.toHaveBeenCalled();
      expect(res).toEqual(savedPref);
    });

    it('allows saving preferences for an existing user when email is omitted', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'u1@example.com' });
      prisma.userPreference.upsert.mockResolvedValue({ userId: 'u1', themeMode: 'dark' });

      const res = await service.savePreferences('u1', { themeMode: 'dark' });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'u1' },
      });
      expect(prisma.user.upsert).not.toHaveBeenCalled();
      expect(res).toEqual({ userId: 'u1', themeMode: 'dark' });
    });
  });

  describe('savePlayback & getPlayback', () => {
    it('retrieves playback by userId or userEmail even when userId differs from email', async () => {
      prisma.userPlayback.findFirst.mockResolvedValue(null);
      prisma.userPlayback.upsert.mockResolvedValue({ id: 'pb1' });

      await service.savePlayback({
        userId: 'google-sub-123',
        userEmail: 'User@Example.com',
        mediaType: 'audio',
        trackId: 'track-1',
        positionSeconds: 42,
        durationSeconds: 300,
      });

      expect(prisma.userPlayback.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userEmail_mediaType: {
              userEmail: 'user@example.com',
              mediaType: 'audio',
            },
          },
        }),
      );

      prisma.userPlayback.findFirst.mockResolvedValue({
        id: 'pb1',
        userId: 'google-sub-123',
        userEmail: 'user@example.com',
        mediaType: 'audio',
        trackId: 'track-1',
        positionSeconds: 42,
      });

      const found = await service.getPlayback({
        userId: 'google-sub-123',
        userEmail: 'user@example.com',
        mediaType: 'audio',
      });

      expect(prisma.userPlayback.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            mediaType: 'audio',
            OR: [
              { userId: 'google-sub-123' },
              { userEmail: 'google-sub-123' },
              { userEmail: 'user@example.com' },
            ],
          },
        }),
      );
      expect(found?.trackId).toBe('track-1');
    });
  });

  describe('Direct DB preference reads & per-field LWW', () => {
    it('reads preferences directly from Postgres without stale 24h cache', async () => {
      const cache = {
        getOrSet: jest.fn(),
        invalidate: jest.fn().mockResolvedValue(undefined),
      };
      const cachedService = new UsersService(prisma, configService, cache as any);
      prisma.userPreference.findUnique.mockResolvedValue({ userId: 'u1', themeMode: 'dark' });

      const got = await cachedService.getPreferences('u1');
      expect(got).toEqual({ userId: 'u1', themeMode: 'dark' });
      expect(cache.getOrSet).not.toHaveBeenCalled();
    });

    it('rejects stale field updates using fieldTimestamps while accepting newer fields', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        themeMode: 'dark',
        languages: ['ta'],
        fieldTimestamps: { themeMode: 2000, languages: 1000 },
      });
      prisma.userPreference.upsert.mockResolvedValue({ userId: 'u1' });

      await service.savePreferences(
        'u1',
        {
          themeMode: 'light', // stale (1500 < 2000)
          languages: ['en'],  // newer (2500 > 1000)
          fieldTimestamps: { themeMode: 1500, languages: 2500 },
        },
        'u1@example.com',
      );

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            languages: ['en'],
            fieldTimestamps: { themeMode: 2000, languages: 2500 },
          }),
        }),
      );
      const updateArg = prisma.userPreference.upsert.mock.calls[0][0].update;
      expect(updateArg.themeMode).toBeUndefined();
    });

    it('persists defaultPage preference via LWW', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        defaultPage: 'feed',
        fieldTimestamps: { defaultPage: 1000 },
      });
      prisma.userPreference.upsert.mockResolvedValue({
        userId: 'u1',
        defaultPage: 'bible',
      });

      await service.savePreferences(
        'u1',
        {
          defaultPage: 'bible',
          fieldTimestamps: { defaultPage: 2000 },
        },
        'u1@example.com',
      );

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            defaultPage: 'bible',
            fieldTimestamps: { defaultPage: 2000 },
          }),
          create: expect.objectContaining({
            defaultPage: 'bible',
          }),
        }),
      );
    });
  });

  describe('upsertWatchItemsBatch & getSyncState', () => {
    it('returns per-op ok/rejected statuses and uses clientUpdatedAt LWW guard', async () => {
      const res = await service.upsertWatchItemsBatch('u1', 'u1@example.com', [
        { opId: 'op1', itemType: 'video_playhead', itemId: 'vid-1', positionSeconds: 55, clientUpdatedAt: 5000 },
        { opId: 'op2', itemType: 'invalid_type' as any, itemId: 'vid-2' },
      ]);

      expect(res.results).toEqual([
        { opId: 'op1', status: 'ok' },
        { opId: 'op2', status: 'rejected' },
      ]);
      expect(prisma.userWatchItem.createMany).toHaveBeenCalledTimes(1);
      expect(prisma.userWatchItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'u1',
            itemType: 'video_playhead',
            itemId: 'vid-1',
            clientUpdatedAt: { lte: new Date(5000) },
          }),
        }),
      );
    });

    it('persists completion and explicit completion tombstones independently from history', async () => {
      const response = await service.upsertWatchItemsBatch('u1', 'u1@example.com', [
        { opId: 'finish', itemType: 'video_completion', itemId: ' vid-1 ', positionSeconds: 120 },
        { opId: 'unset', itemType: 'video_completion', itemId: 'vid-1', isDeleted: true },
        { opId: 'remove-history', itemType: 'video_history', itemId: 'vid-1', isDeleted: true },
      ]);

      expect(response.results).toEqual([
        { opId: 'finish', status: 'ok' },
        { opId: 'unset', status: 'ok' },
        { opId: 'remove-history', status: 'ok' },
      ]);
      expect(prisma.userWatchItem.createMany).toHaveBeenCalledTimes(3);
      expect(prisma.userWatchItem.createMany).toHaveBeenNthCalledWith(1, {
        data: [expect.objectContaining({
          userId: 'u1',
          itemType: 'video_completion',
          itemId: 'vid-1',
          positionSeconds: 0,
          durationSeconds: 0,
          payloadJson: null,
          isDeleted: false,
        })],
        skipDuplicates: true,
      });
      expect(prisma.userWatchItem.createMany).toHaveBeenNthCalledWith(2, {
        data: [expect.objectContaining({ itemType: 'video_completion', isDeleted: true })],
        skipDuplicates: true,
      });
      expect(prisma.userWatchItem.createMany).toHaveBeenNthCalledWith(3, {
        data: [expect.objectContaining({ itemType: 'video_history', isDeleted: true })],
        skipDuplicates: true,
      });
    });

    it('returns bounded hydrated state from getSyncState', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({ userId: 'u1', languages: ['en'] });
      prisma.channelSubscription.findMany.mockResolvedValue([
        { channelId: 'ch-1', isActive: true, clientUpdatedAt: new Date(1000) },
        { channelId: 'ch-2', isActive: false, clientUpdatedAt: new Date(2000) },
      ]);
      prisma.userWatchItem.findMany
        .mockResolvedValueOnce([{ itemId: 'v-wl', isDeleted: false, clientUpdatedAt: new Date(3000) }]) // watch_later
        .mockResolvedValueOnce([]) // video_history
        .mockResolvedValueOnce([
          { itemId: 'v-wl', isDeleted: false, clientUpdatedAt: new Date(5000) },
          { itemId: 'v-removed', isDeleted: true, clientUpdatedAt: new Date(6000) },
        ]) // favourite_video
        .mockResolvedValueOnce([
          { itemId: 's-wl', isDeleted: false, clientUpdatedAt: new Date(7000) },
        ]) // favourite_short
        .mockResolvedValueOnce([{ itemId: 'v-wl', positionSeconds: 12, durationSeconds: 120, isDeleted: false, clientUpdatedAt: new Date(4000) }]) // video_playhead
        .mockResolvedValueOnce([
          { itemId: 'v-wl', isDeleted: false, clientUpdatedAt: new Date(8000) },
          { itemId: 'v-old', isDeleted: false, clientUpdatedAt: new Date(9000) },
          { itemId: 'v-reset', isDeleted: true, clientUpdatedAt: new Date(10000) },
        ]); // video_completion
      prisma.userWatchItem.findFirst.mockResolvedValue(null);
      prisma.video.findMany.mockResolvedValue([
        { id: 'v-wl', title: 'Test Video' },
        { id: 's-wl', title: 'Test Short', type: 'SHORT' },
      ]);

      const state = await service.getSyncState('u1', 'u1@example.com');
      expect(state.subscriptions).toEqual(['ch-1']);
      expect(state.subscriptionTombstones).toEqual({ 'ch-2': 2000 });
      expect(state.watchLater).toHaveLength(1);
      expect(state.favouriteVideos).toHaveLength(1);
      expect(state.favouriteVideos[0].favouriteAt).toBe(5000);
      expect(state.favouriteVideoTombstones).toEqual({ 'v-removed': 6000 });
      expect(state.favouriteShorts).toHaveLength(1);
      expect(state.favouriteShorts[0].video.type).toBe('SHORT');
      expect(state.videoPlayheads['v-wl']).toEqual({ positionSeconds: 12, durationSeconds: 120, updatedAt: 4000 });
      expect(state.videoCompletedIds).toEqual(['v-wl', 'v-old']);
      expect(state.videoCompletionTimes).toEqual({ 'v-wl': 8000, 'v-old': 9000 });
      expect(state.videoCompletionTombstones).toEqual({ 'v-reset': 10000 });
      expect(prisma.userWatchItem.findMany).toHaveBeenCalledWith({
        where: { userId: 'u1', itemType: 'video_completion' },
        select: { itemId: true, isDeleted: true, clientUpdatedAt: true },
        orderBy: { itemId: 'asc' },
      });
      expect(state.playlists).toEqual([]);
      expect(state.playlistTombstones).toEqual({});
    });

    it('includes playlists and playlistTombstones from UserPlaylistsService in getSyncState', async () => {
      const playlistSlice = {
        playlists: [
          {
            id: 'pl-1',
            title: 'Favorites',
            description: null,
            thumbnailUrl: null,
            videoCount: 0,
            videos: [],
            createdAt: '2026-11-27T00:00:00.000Z',
            updatedAt: '2026-11-27T00:00:00.000Z',
            clientUpdatedAt: 8000,
          },
        ],
        playlistTombstones: { 'pl-old': 9000 },
      };
      const userPlaylistsService = {
        getPlaylistsSyncSlice: jest.fn().mockResolvedValue(playlistSlice),
      };
      const serviceWithPlaylists = new UsersService(
        prisma,
        configService,
        undefined,
        userPlaylistsService as any,
      );

      prisma.userPreference.findUnique.mockResolvedValue({ userId: 'u1', languages: ['en'] });
      prisma.channelSubscription.findMany.mockResolvedValue([]);
      prisma.userWatchItem.findMany.mockResolvedValue([]);
      prisma.userWatchItem.findFirst.mockResolvedValue(null);

      const state = await serviceWithPlaylists.getSyncState('u1', 'u1@example.com');
      expect(userPlaylistsService.getPlaylistsSyncSlice).toHaveBeenCalledWith(
        'u1',
        expect.any(Map),
      );
      expect(state.playlists).toEqual(playlistSlice.playlists);
      expect(state.playlistTombstones).toEqual({ 'pl-old': 9000 });
    });

    it('returns videoSearches and videoSearchTombstones from batched watch items', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({ userId: 'u1', languages: ['en'] });
      prisma.channelSubscription.findMany.mockResolvedValue([]);
      (prisma as any).$queryRaw = jest.fn().mockResolvedValue([
        {
          itemType: 'video_search',
          itemId: 'faith',
          payloadJson: JSON.stringify({ query: 'Faith' }),
          isDeleted: false,
          clientUpdatedAt: new Date(5000),
        },
        {
          itemType: 'video_search',
          itemId: 'grace',
          payloadJson: null,
          isDeleted: false,
          clientUpdatedAt: new Date(4000),
        },
        {
          itemType: 'video_search',
          itemId: 'old',
          payloadJson: JSON.stringify({ query: 'old' }),
          isDeleted: true,
          clientUpdatedAt: new Date(6000),
        },
      ]);

      const state = await service.getSyncState('u1', 'u1@example.com');
      expect(state.videoSearches).toEqual([
        { query: 'Faith', updatedAt: 5000 },
        { query: 'grace', updatedAt: 4000 },
      ]);
      expect(state.videoSearchTombstones).toEqual({ old: 6000 });
    });
  });
});

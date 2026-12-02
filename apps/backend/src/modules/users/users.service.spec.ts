import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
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
      audioTrack: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      audioSeries: {
        findMany: jest.fn().mockResolvedValue([]),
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
      expect(createData.videoChannelIds).toBeUndefined();
      expect(createData.shortsChannelIds).toBeUndefined();
      expect(createData.bibleVersionIds).toBeUndefined();
      expect(createData.dailyReminderEnabled).toBeUndefined();
      expect(createData.dailyReminderTime).toBeUndefined();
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
      expect(upsertCreate.videoChannelIds).toBeUndefined();
      expect(upsertCreate.shortsChannelIds).toBeUndefined();
      expect(upsertCreate.bibleVersionIds).toBeUndefined();
      expect(upsertCreate.dailyReminderEnabled).toBeUndefined();
      expect(upsertCreate.dailyReminderTime).toBeUndefined();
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
        include: { preference: true },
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
        ]) // liked_video
        .mockResolvedValueOnce([
          { itemId: 's-wl', isDeleted: false, clientUpdatedAt: new Date(7000) },
        ]) // liked_short
        .mockResolvedValueOnce([{ itemId: 'v-wl', positionSeconds: 12, isDeleted: false, clientUpdatedAt: new Date(4000) }]); // video_playhead
      prisma.userWatchItem.findFirst.mockResolvedValue(null);
      prisma.video.findMany.mockResolvedValue([
        { id: 'v-wl', title: 'Test Video' },
        { id: 's-wl', title: 'Test Short', type: 'SHORT' },
      ]);

      const state = await service.getSyncState('u1', 'u1@example.com');
      expect(state.subscriptions).toEqual(['ch-1']);
      expect(state.subscriptionTombstones).toEqual({ 'ch-2': 2000 });
      expect(state.watchLater).toHaveLength(1);
      expect(state.likedVideos).toHaveLength(1);
      expect(state.likedVideos[0].likedAt).toBe(5000);
      expect(state.likedVideoTombstones).toEqual({ 'v-removed': 6000 });
      expect(state.likedShorts).toHaveLength(1);
      expect(state.likedShorts[0].video.type).toBe('SHORT');
      expect(state.videoPlayheads['v-wl']).toEqual({ positionSeconds: 12, updatedAt: 4000 });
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
  });

  describe('Audio preferences & monotonic audioHistoryClearBefore', () => {
    it('validates and persists audio preferences and serializes BigInt watermark to number', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        audioNavigationPlayback: 'keepPlaying',
        audioPlaybackSpeed: 1.0,
        audioHistoryClearBefore: BigInt(1000),
        videoBackgroundAudioHandoff: true,
        fieldTimestamps: {},
      });
      prisma.userPreference.upsert.mockResolvedValue({
        userId: 'u1',
        audioNavigationPlayback: 'pause',
        audioPlaybackSpeed: 1.5,
        audioHistoryClearBefore: BigInt(5000),
        videoBackgroundAudioHandoff: false,
      });

      const res = await service.savePreferences(
        'u1',
        {
          audioNavigationPlayback: 'pause',
          audioPlaybackSpeed: 1.5,
          audioHistoryClearBefore: 5000,
          videoBackgroundAudioHandoff: false,
          clientUpdatedAt: 6000,
        },
        'u1@example.com',
      );

      expect(prisma.userPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            audioNavigationPlayback: 'pause',
            audioPlaybackSpeed: 1.5,
            audioHistoryClearBefore: BigInt(5000),
            videoBackgroundAudioHandoff: false,
          }),
        }),
      );
      expect(res.audioHistoryClearBefore).toBe(5000);
      expect(typeof res.audioHistoryClearBefore).toBe('number');
      expect(() => JSON.stringify(res)).not.toThrow();
    });

    it('merges audioHistoryClearBefore monotonically (max of existing and incoming)', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        audioHistoryClearBefore: BigInt(9000),
        fieldTimestamps: {},
      });
      prisma.userPreference.upsert.mockResolvedValue({
        userId: 'u1',
        audioHistoryClearBefore: BigInt(9000),
      });

      const res = await service.savePreferences(
        'u1',
        { audioHistoryClearBefore: 4000 },
        'u1@example.com',
      );

      const updateArg = prisma.userPreference.upsert.mock.calls[0][0].update;
      expect(updateArg.audioHistoryClearBefore).toBeUndefined();
      expect(res.audioHistoryClearBefore).toBe(9000);
    });

    it('rejects invalid audio preference values with BadRequestException', async () => {
      await expect(
        service.savePreferences(
          'u1',
          { audioNavigationPlayback: 'stop' as any },
          'u1@example.com',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.savePreferences(
          'u1',
          { audioPlaybackSpeed: 0.25 },
          'u1@example.com',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.savePreferences(
          'u1',
          { audioPlaybackSpeed: 3.5 },
          'u1@example.com',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.savePreferences(
          'u1',
          { videoBackgroundAudioHandoff: 'yes' as any },
          'u1@example.com',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.savePreferences(
          'u1',
          { audioHistoryClearBefore: -100 },
          'u1@example.com',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('serializes BigInt audioHistoryClearBefore in getPreferences', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        audioHistoryClearBefore: BigInt(1700000000000),
      });

      const res = await service.getPreferences('u1');
      expect(res.audioHistoryClearBefore).toBe(1700000000000);
      expect(typeof res.audioHistoryClearBefore).toBe('number');
    });
  });

  describe('Unified audio/video watch items, speaker stripping, and audio state hydration', () => {
    it('accepts all unified audio/video watch item types and strips speaker from audio payloadJson', async () => {
      const res = await service.upsertWatchItemsBatch('u1', 'u1@example.com', [
        {
          opId: 'a1',
          itemType: 'audio_history',
          itemId: 'trk-1',
          positionSeconds: 30,
          durationSeconds: 600,
          payloadJson: JSON.stringify({
            id: 'trk-1',
            title: 'Grace',
            speaker: 'Should Be Stripped',
            nested: { speaker: 'Also Stripped', keep: true },
          }),
          clientUpdatedAt: 5000,
        },
        { opId: 'a2', itemType: 'audio_playhead', itemId: 'trk-1', positionSeconds: 45, durationSeconds: 600, clientUpdatedAt: 5000 },
        { opId: 'a3', itemType: 'audio_like', itemId: 'trk-1', clientUpdatedAt: 5000 },
        { opId: 'a4', itemType: 'video_like', itemId: 'vid-1', clientUpdatedAt: 5000 },
        { opId: 'a5', itemType: 'audio_listen_later', itemId: 'trk-2', clientUpdatedAt: 5000 },
        { opId: 'a6', itemType: 'audio_saved_series', itemId: 'ser-1', clientUpdatedAt: 5000 },
      ]);

      expect(res.results).toEqual([
        { opId: 'a1', status: 'ok' },
        { opId: 'a2', status: 'ok' },
        { opId: 'a3', status: 'ok' },
        { opId: 'a4', status: 'ok' },
        { opId: 'a5', status: 'ok' },
        { opId: 'a6', status: 'ok' },
      ]);

      const createdPayload = JSON.parse(
        prisma.userWatchItem.createMany.mock.calls[0][0].data[0].payloadJson,
      );
      expect(createdPayload.speaker).toBeUndefined();
      expect(createdPayload.nested.speaker).toBeUndefined();
      expect(createdPayload.nested.keep).toBe(true);
    });

    it('never writes speaker to UserPlayback for mediaType audio and strips speaker from payloadJson', async () => {
      prisma.userPlayback.findFirst.mockResolvedValue(null);
      prisma.userPlayback.upsert.mockResolvedValue({ id: 'pb-audio' });

      const res = await service.savePlayback({
        userId: 'u1',
        userEmail: 'u1@example.com',
        mediaType: 'audio',
        trackId: 'trk-1',
        speaker: 'Forbidden Speaker',
        positionSeconds: 12,
        durationSeconds: 120,
        payloadJson: JSON.stringify({ id: 'trk-1', speaker: 'Forbidden' }),
      });

      const upsertCall = prisma.userPlayback.upsert.mock.calls[0][0];
      expect(upsertCall.create.speaker).toBeUndefined();
      expect(upsertCall.update.speaker).toBeUndefined();
      expect(JSON.parse(upsertCall.create.payloadJson).speaker).toBeUndefined();
      expect((res.playback as any).speaker).toBeUndefined();
    });

    it('hydrates audioHistory (filtered by audioHistoryClearBefore), audioPlayheads, audioLikes, videoLikes, audioListenLater, audioSavedSeries with zero speaker field', async () => {
      prisma.userPreference.findUnique.mockResolvedValue({
        userId: 'u1',
        languages: ['en'],
        audioHistoryClearBefore: BigInt(4000),
      });
      prisma.channelSubscription.findMany.mockResolvedValue([]);
      prisma.userWatchItem.findMany
        .mockResolvedValueOnce([]) // watch_later
        .mockResolvedValueOnce([]) // video_history
        .mockResolvedValueOnce([]) // liked_video
        .mockResolvedValueOnce([]) // liked_short
        .mockResolvedValueOnce([]) // video_playhead
        .mockResolvedValueOnce([
          { itemId: 'trk-new', positionSeconds: 50, durationSeconds: 300, isDeleted: false, clientUpdatedAt: new Date(5000) },
          { itemId: 'trk-old', positionSeconds: 10, durationSeconds: 300, isDeleted: false, clientUpdatedAt: new Date(3000) }, // filtered by watermark 4000
          { itemId: 'trk-del', positionSeconds: 0, durationSeconds: 0, isDeleted: true, clientUpdatedAt: new Date(6000) },
        ]) // audio_history
        .mockResolvedValueOnce([
          { itemId: 'trk-new', positionSeconds: 50, durationSeconds: 300, isDeleted: false, clientUpdatedAt: new Date(5500) },
        ]) // audio_playhead
        .mockResolvedValueOnce([
          { itemId: 'trk-new', isDeleted: false, clientUpdatedAt: new Date(6000) },
          { itemId: 'trk-unliked', isDeleted: true, clientUpdatedAt: new Date(6100) },
        ]) // audio_like
        .mockResolvedValueOnce([
          { itemId: 'vid-1', isDeleted: false, clientUpdatedAt: new Date(6200) },
          { itemId: 'vid-unliked', isDeleted: true, clientUpdatedAt: new Date(6300) },
        ]) // video_like
        .mockResolvedValueOnce([
          { itemId: 'trk-new', isDeleted: false, clientUpdatedAt: new Date(6400) },
        ]) // audio_listen_later
        .mockResolvedValueOnce([
          { itemId: 'ser-1', isDeleted: false, clientUpdatedAt: new Date(6500) },
        ]); // audio_saved_series
      prisma.userWatchItem.findFirst.mockResolvedValue(null);
      prisma.video.findMany.mockResolvedValue([{ id: 'vid-1', title: 'Liked Video' }]);
      prisma.audioTrack.findMany.mockResolvedValue([
        {
          id: 'trk-new',
          seriesId: 'ser-1',
          title: 'Morning Message',
          sequence: 1,
          durationSeconds: 300,
          audioUrl: 'https://cdn.example.com/trk-new.mp3',
          contentKind: 'teaching',
          languages: ['en'],
          topics: ['grace'],
          series: { id: 'ser-1', title: 'Grace Series', coverUrl: 'https://cdn.example.com/cover.jpg' },
        },
      ]);
      prisma.audioSeries.findMany.mockResolvedValue([
        {
          id: 'ser-1',
          title: 'Grace Series',
          description: 'Desc',
          coverUrl: 'https://cdn.example.com/cover.jpg',
          collectionType: 'series',
          contentKinds: ['teaching'],
          languages: ['en'],
          topics: ['grace'],
          trackCount: 10,
          channel: { id: 'ch-1', name: 'Grace Channel', thumbnail: null },
        },
      ]);

      const state = await service.getSyncState('u1', 'u1@example.com');

      expect(state.audioHistoryClearBefore).toBe(4000);
      expect(state.audioHistory).toHaveLength(1);
      expect(state.audioHistory[0].trackId).toBe('trk-new');
      expect((state.audioHistory[0].audioTrack as any).speaker).toBeUndefined();
      expect(state.audioHistoryTombstones).toEqual({ 'trk-del': 6000 });
      expect(state.audioPlayheads['trk-new']).toEqual({
        positionSeconds: 50,
        durationSeconds: 300,
        updatedAt: 5500,
      });
      expect(state.audioLikes).toHaveLength(1);
      expect(state.audioLikes[0].trackId).toBe('trk-new');
      expect(state.audioLikeTombstones).toEqual({ 'trk-unliked': 6100 });
      expect(state.videoLikes).toHaveLength(1);
      expect(state.videoLikes[0].videoId).toBe('vid-1');
      expect(state.videoLikeTombstones).toEqual({ 'vid-unliked': 6300 });
      expect(state.audioListenLater).toHaveLength(1);
      expect(state.audioSavedSeries).toHaveLength(1);
      expect(state.audioSavedSeries[0].series.title).toBe('Grace Series');
      expect((state.audioSavedSeries[0].series as any).speaker).toBeUndefined();
    });
  });
});

import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { LegacyUserLoginRefresh } from './legacy-user-login-refresh';

const integration = process.env.LEGACY_TEST_DATABASE_URL ? describe : describe.skip;

integration('verified legacy migration (Postgres)', () => {
  const legacy = new PrismaClient({ datasources: { db: { url: process.env.LEGACY_TEST_DATABASE_URL } } });
  const target = new PrismaClient();
  const id = 'migration_' + randomUUID();
  const email = id + '@example.org';
  const channel = 'channel_' + id;
  const video = 'video_' + id;
  const playlist = 'playlist_' + id;
  const collidingWatchId = randomUUID();
  let service: LegacyUserLoginRefresh;
  const oldUrl = process.env.LEGACY_USER_READ_DATABASE_URL;
  const oldEnabled = process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED;

  beforeAll(async () => {
    process.env.LEGACY_USER_READ_DATABASE_URL = process.env.LEGACY_TEST_DATABASE_URL;
    process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED = 'true';
    service = new LegacyUserLoginRefresh(target as any);
    await legacy.user.create({ data: { id, email } });
    await target.user.create({ data: { id, email } });
    await legacy.channel.create({ data: { id: channel, name: 'Test channel' } });
    await legacy.channelSubscription.create({ data: { userId: id, channelId: channel } });
    await legacy.video.create({ data: { id: video, title: 'Personal video', description: '',
      thumbnail: '', channelId: channel, channelName: 'Test channel', publishedAt: new Date(),
      duration: '10:00', creatorUserId: id, creatorEmail: email } });
    await legacy.userPlaylist.create({ data: { id: playlist, userId: id, title: 'Saved',
      items: { create: { videoId: video, position: 0 } } } });
    await legacy.userPreference.create({ data: { userId: id, themeMode: 'dark' } });
    await legacy.userWatchItem.create({ data: { userId: id, itemType: 'video_history',
      itemId: video, positionSeconds: 10, clientUpdatedAt: new Date('2025-01-01') } });
    await target.userWatchItem.create({ data: { userId: id, itemType: 'video_history',
      itemId: video, positionSeconds: 50, clientUpdatedAt: new Date('2026-01-01') } });
    await legacy.userWatchItem.create({ data: { id: collidingWatchId, userId: id,
      itemType: 'video_history', itemId: 'legacy-only' } });
    await target.userWatchItem.create({ data: { id: collidingWatchId, userId: id,
      itemType: 'video_history', itemId: 'v2-only' } });
    await legacy.analyticsEvent.create({ data: { userId: id, actorId: 'u:' + id, deviceId: 'device',
      platform: 'android', eventType: 'action', featureKey: 'video', clientTimestamp: new Date() } });
  });

  afterAll(async () => {
    await service?.onModuleDestroy();
    for (const db of [legacy, target]) {
      await db.analyticsEvent.deleteMany({ where: { userId: id } });
      await db.video.deleteMany({ where: { id: video } });
      await db.user.deleteMany({ where: { id } });
      await db.channel.deleteMany({ where: { id: channel } });
      await db.$disconnect();
    }
    if (oldUrl === undefined) delete process.env.LEGACY_USER_READ_DATABASE_URL;
    else process.env.LEGACY_USER_READ_DATABASE_URL = oldUrl;
    if (oldEnabled === undefined) delete process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED;
    else process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED = oldEnabled;
  });

  it('copies only the signed-in user, preserves newer V2 data, and records completion', async () => {
    await expect(service.refresh(id, email)).resolves.toBe('ok');
    expect(await target.legacyUserLoginRefresh.findUnique({ where: { userId: id } })).not.toBeNull();
    expect(await target.legacyUserMigrationRequest.findUnique({ where: { userId: id } })).toBeNull();
    expect(await target.channelSubscription.count({ where: { userId: id, channelId: channel } })).toBe(1);
    expect(await target.video.findUnique({ where: { id: video } })).toMatchObject({ creatorUserId: id });
    expect(await target.userPreference.findUnique({ where: { userId: id } })).toMatchObject({ themeMode: 'dark' });
    expect(await target.userWatchItem.findFirst({ where: { userId: id, itemId: video } })).toMatchObject({ positionSeconds: 50 });
    expect(await target.userWatchItem.findUnique({ where: { id: collidingWatchId } })).toMatchObject({ itemId: 'v2-only' });
    expect(await target.userWatchItem.findFirst({ where: { userId: id, itemId: 'legacy-only' } })).not.toBeNull();
    expect(await target.userPlaylistItem.count({ where: { playlistId: playlist } })).toBe(1);
    expect(await target.analyticsEvent.count({ where: { userId: id } })).toBe(1);
    await legacy.userPreference.update({ where: { userId: id }, data: { themeMode: 'light' } });
    await expect(service.refresh(id, email)).resolves.toBe('ok');
    expect(await target.userPreference.findUnique({ where: { userId: id } })).toMatchObject({ themeMode: 'dark' });
  });
});

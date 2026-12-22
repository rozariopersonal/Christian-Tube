import { LegacyUserLoginRefresh, legacyUpsertSql } from './legacy-user-login-refresh';

describe('legacy login refresh', () => {
  const originalEnabled = process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED;
  const originalUrl = process.env.LEGACY_USER_READ_DATABASE_URL;
  afterEach(() => {
    if (originalEnabled === undefined) delete process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED;
    else process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED = originalEnabled;
    if (originalUrl === undefined) delete process.env.LEGACY_USER_READ_DATABASE_URL;
    else process.env.LEGACY_USER_READ_DATABASE_URL = originalUrl;
  });

  function setup(user: any) {
    delete process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED;
    const target: any = {
      legacyUserLoginRefresh: { findUnique: jest.fn().mockResolvedValue(null) },
      legacyUserSyncExclusion: { findUnique: jest.fn().mockResolvedValue(null) },
      legacyUserMigrationRequest: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ attempts: 0 }) },
      user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      $transaction: jest.fn(),
    };
    const service = new LegacyUserLoginRefresh(target);
    (service as any).source = {
      $transaction: jest.fn(async fn => fn({
        $executeRawUnsafe: jest.fn(),
        $queryRawUnsafe: jest.fn().mockResolvedValue(user ? [user] : []),
      })),
    };
    return { service, target };
  }

  it('backs off empty migration retries and retries promptly after failure', async () => {
    jest.useFakeTimers();
    try {
      const { service, target } = setup(null);
      target.legacyUserMigrationRequest.findMany = jest.fn().mockResolvedValue([]);
      await service.pollVerifiedRequests();
      jest.advanceTimersByTime(300_000);
      await service.pollVerifiedRequests();
      jest.advanceTimersByTime(300_000);
      await service.pollVerifiedRequests();
      expect(target.legacyUserMigrationRequest.findMany).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(600_000);
      target.legacyUserMigrationRequest.findMany.mockRejectedValueOnce(new Error('offline'));
      await service.pollVerifiedRequests();
      await service.pollVerifiedRequests();
      expect(target.legacyUserMigrationRequest.findMany).toHaveBeenCalledTimes(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects unsafe identifiers', () => {
    expect(() => legacyUpsertSql('UserItem; DROP', ['id'], ['id'], 'updatedAt')).toThrow();
    expect(() => legacyUpsertSql('UserPreference', ['userId'], ['userId'], 'updatedAt')).toThrow();
  });

  it('merges preference fields by their individual timestamps', () => {
    const statement = legacyUpsertSql('UserPreference',
      ['id', 'userId', 'themeMode', 'fieldTimestamps', 'updatedAt'], ['userId'], 'updatedAt');
    expect(statement).toContain('jsonb_build_object');
    expect(statement).toContain('GREATEST');
    expect(statement).toContain('"themeMode" = CASE');
  });

  it('preserves newer V2 records in ordinary merges', () => {
    expect(legacyUpsertSql('UserWatchItem', ['id', 'userId', 'itemType', 'itemId', 'isDeleted', 'clientUpdatedAt'],
      ['userId', 'itemType', 'itemId'], 'clientUpdatedAt'))
      .toContain('WHERE EXCLUDED."clientUpdatedAt" > dst."clientUpdatedAt"');
  });

  it('replaces colliding surrogate IDs while keeping natural-key merges', () => {
    const statement = legacyUpsertSql('UserWatchItem',
      ['id', 'userId', 'itemType', 'itemId', 'clientUpdatedAt'],
      ['userId', 'itemType', 'itemId'], 'clientUpdatedAt');
    expect(statement).toContain('occupied.id = src.id');
    expect(statement).toContain('gen_random_uuid()::text');
    expect(statement).toContain('ON CONFLICT ("userId", "itemType", "itemId")');
    expect(statement).toContain('IS DISTINCT FROM');
  });

  it('blocks a verified account when the legacy account is blocked', async () => {
    const { service, target } = setup({ email: 'u@example.org', isBlocked: true });
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe('blocked');
    expect(target.user.updateMany).toHaveBeenCalledWith({ where: { id: 'u' }, data: { isBlocked: true } });
    expect(target.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a mismatched legacy identity', async () => {
    const { service, target } = setup({ email: 'other@example.org', isBlocked: false });
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe('conflict');
    expect(target.$transaction).not.toHaveBeenCalled();
  });

  it('keeps a verified migration pending when legacy is unavailable', async () => {
    const { service, target } = setup(null);
    (service as any).source.$transaction.mockRejectedValue(new Error('unavailable'));
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe('pending');
    expect(target.legacyUserMigrationRequest.upsert).toHaveBeenCalledWith({ where: { userId: 'u' }, create: { userId: 'u' }, update: {} });
    expect(target.legacyUserMigrationRequest.updateMany).toHaveBeenCalled();
    expect(target.$transaction).not.toHaveBeenCalled();
  });

  it('skips a completed refresh', async () => {
    const { service, target } = setup(null);
    target.legacyUserLoginRefresh.findUnique.mockResolvedValue({ userId: 'u' });
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe('ok');
    expect((service as any).source.$transaction).not.toHaveBeenCalled();
  });

  function fullSetup(acquired = true, excluded = false) {
    const fields: Record<string, string[]> = {
      ChannelSubscription: ['id', 'userId', 'channelId', 'clientUpdatedAt'],
      UserPreference: ['id', 'userId', 'themeMode', 'fieldTimestamps', 'updatedAt'],
      UserWatchItem: ['id', 'userId', 'itemType', 'itemId', 'clientUpdatedAt'],
      UserItem: ['id', 'userId', 'clientUpdatedAt'],
      UserPlayback: ['id', 'userEmail', 'mediaType', 'updatedAt'],
      UserPlaylist: ['id', 'userId', 'clientUpdatedAt'],
      UserNotificationRead: ['id', 'userId', 'videoId', 'readAt'],
      UserPlaylistItem: ['id', 'playlistId', 'videoId'],
      Video: ['id', 'creatorUserId', 'creatorEmail', 'updatedAt'],
      ShortCreation: ['id', 'userId', 'userEmail', 'updatedAt'],
      ShortRequest: ['id', 'userId', 'userEmail', 'status', 'updatedAt'],
      Channel: ['id'], VideoGroup: ['id'],
      AnalyticsEvent: ['id', 'userId', 'actorId', 'createdAt'],
      UserFeatureSummary: ['id', 'userId', 'actorId', 'lastUsedAt'],
      DiscoveryNudgeEvent: ['id', 'userId', 'actorId', 'shownAt'],
    };
    const columns = Object.entries(fields).flatMap(([table_name, names]) =>
      names.map(column_name => ({ table_name, column_name })));
    const source = {
      $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      $queryRawUnsafe: jest.fn(async (query: string) => {
        if (query.includes('information_schema')) return columns;
        if (query.startsWith('SELECT email')) return [{ email: 'u@example.org', isBlocked: false }];
        if (query.includes('AS "tableName"')) {
          const empty = new Set(['Video', 'ShortCreation', 'ShortRequest', 'AnalyticsEvent',
            'UserFeatureSummary', 'DiscoveryNudgeEvent']);
          return Object.keys(fields).filter(table => !['Channel', 'VideoGroup', 'UserPlaylistItem'].includes(table))
            .map(tableName => ({ tableName, data: empty.has(tableName) ? [] :
              [tableName === 'UserPlaylist' ? { id: 'pl', userId: 'u' } : { id: 'row', userId: 'u' }] }));
        }
        if (query.includes('FROM "UserPlaylistItem"')) return [{ data: { id: 'pi', playlistId: 'pl', videoId: 'v' } }];
        if (query.includes('FROM "UserPlaylist"')) return [{ data: { id: 'pl', userId: 'u' } }];
        if (/FROM "(Video|ShortCreation|ShortRequest|AnalyticsEvent|UserFeatureSummary|DiscoveryNudgeEvent)"/.test(query)) return [];
        return [{ data: { id: 'row', userId: 'u' } }];
      }),
    };
    const tx = {
      $queryRawUnsafe: jest.fn(async (query: string) =>
        query.includes('pg_try') ? [{ acquired }] : [{ userId: 'u' }]),
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      legacyUserSyncExclusion: { findUnique: jest.fn().mockResolvedValue(excluded ? { userId: 'u' } : null) },
      legacyUserLoginRefresh: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      legacyUserMigrationRequest: { deleteMany: jest.fn(), updateMany: jest.fn() },
    };
    const target: any = {
      $queryRawUnsafe: jest.fn().mockResolvedValue(columns),
      $transaction: jest.fn(async fn => fn(tx)),
      legacyUserLoginRefresh: { findUnique: jest.fn().mockResolvedValue(null) },
      legacyUserSyncExclusion: { findUnique: jest.fn().mockResolvedValue(null) },
      legacyUserMigrationRequest: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn() },
    };
    const service = new LegacyUserLoginRefresh(target);
    (service as any).source = { $transaction: jest.fn(async fn => fn(source)) };
    return { service, tx, source };
  }

  it('merges the snapshot, replaces winning playlists and records completion', async () => {
    const { service, tx, source } = fullSetup();
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe('ok');
    expect(source.$executeRawUnsafe).toHaveBeenCalledWith('SET TRANSACTION READ ONLY');
    const snapshotQueries = source.$queryRawUnsafe.mock.calls.filter(([q]) => q.includes('AS "tableName"'));
    expect(snapshotQueries).toHaveLength(1);
    expect(snapshotQueries[0][0]).toContain(' UNION ALL ');
    expect(tx.$executeRawUnsafe.mock.calls.some(([q]) => q.startsWith('DELETE FROM "UserPlaylistItem"'))).toBe(true);
    expect(tx.legacyUserLoginRefresh.create).toHaveBeenCalledWith({ data: { userId: 'u' } });
  });

  it.each([[false, false], [true, true]])('leaves busy or excluded accounts for later', async (acquired, excluded) => {
    const { service, tx } = fullSetup(acquired, excluded);
    await expect(service.refresh('u', 'u@example.org')).resolves.toBe(acquired ? 'ok' : 'pending');
    expect(tx.legacyUserLoginRefresh.create).not.toHaveBeenCalled();
  });
});

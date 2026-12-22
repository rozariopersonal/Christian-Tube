import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asReadOnlyPostgresUrl } from '../prisma/read-only-postgres-url';
import { IdlePollGate } from '../../services/idle-poll-gate';

const specs = [
  { table: 'ChannelSubscription', keys: ['userId', 'channelId'], stamp: 'clientUpdatedAt' },
  { table: 'UserPreference', keys: ['userId'], stamp: 'updatedAt' },
  { table: 'UserWatchItem', keys: ['userId', 'itemType', 'itemId'], stamp: 'clientUpdatedAt' },
  { table: 'UserItem', keys: ['userId', 'id'], stamp: 'clientUpdatedAt' },
  { table: 'UserPlayback', keys: ['userEmail', 'mediaType'], stamp: 'updatedAt' },
  { table: 'UserPlaylist', keys: ['id'], stamp: 'clientUpdatedAt' },
  { table: 'UserNotificationRead', keys: ['userId', 'videoId'], stamp: 'readAt' },
  { table: 'Video', keys: ['id'], stamp: 'updatedAt' },
  { table: 'ShortCreation', keys: ['id'], stamp: 'updatedAt' },
  { table: 'ShortRequest', keys: ['id'], stamp: 'updatedAt' },
  { table: 'AnalyticsEvent', keys: ['id'], stamp: 'createdAt' },
  { table: 'UserFeatureSummary', keys: ['id'], stamp: 'lastUsedAt' },
  { table: 'DiscoveryNudgeEvent', keys: ['id'], stamp: 'shownAt' },
];
const preferences = [
  'languages', 'videoChannelIds', 'shortsChannelIds', 'primaryBibleVersionId',
  'bibleVersionIds', 'themeMode', 'accentColor', 'defaultPage', 'dailyReminderEnabled',
  'dailyReminderTime', 'lockScreenWordFeedEnabled', 'lockScreenRefreshIntervalMinutes',
  'hasCompletedOnboarding',
];
const quote = (s: string) => {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(s)) throw new Error('Invalid column');
  return '"' + s + '"';
};

export function legacyUpsertSql(table: string, fields: string[], keys: string[], stamp: string): string {
  const names = fields.map(quote).join(', ');
  // Legacy IDs can already belong to a different V2 row. Natural-key
  // conflicts still merge into the existing row, while unrelated IDs are replaced.
  const select = fields.includes('id') && !keys.includes('id')
    ? fields.map(field => field === 'id'
      ? 'CASE WHEN EXISTS (SELECT 1 FROM ' + quote(table) + ' occupied WHERE occupied.id = src.id AND ROW(' +
        keys.map(key => 'occupied.' + quote(key)).join(', ') + ') IS DISTINCT FROM ROW(' +
        keys.map(key => 'src.' + quote(key)).join(', ') +
        ')) THEN gen_random_uuid()::text ELSE src.id END AS "id"'
      : 'src.' + quote(field)).join(', ')
    : names;
  const base = 'INSERT INTO ' + quote(table) + ' AS dst (' + names + ') SELECT ' + select +
    ' FROM jsonb_populate_recordset(NULL::' + quote(table) + ', $1::jsonb) AS src';
  if (['Video', 'ShortCreation', 'ShortRequest', 'AnalyticsEvent', 'UserFeatureSummary', 'DiscoveryNudgeEvent'].includes(table)) {
    return base + ' ON CONFLICT DO NOTHING';
  }
  const conflict = ' ON CONFLICT (' + keys.map(quote).join(', ') + ') DO UPDATE SET ';
  if (table === 'UserPreference') {
    const prefs = preferences.filter(f => fields.includes(f));
    if (!prefs.length || !fields.includes('fieldTimestamps')) throw new Error('Missing preference timestamps');
    const time = (alias: string, f: string) => '(CASE WHEN jsonb_typeof(' + alias +
      '."fieldTimestamps" -> ' + "'" + f + "') = 'number' THEN (" + alias +
      '."fieldTimestamps" ->> ' + "'" + f + "')::numeric ELSE extract(epoch from " +
      alias + '."updatedAt") * 1000 END)';
    const newer = (f: string) => time('EXCLUDED', f) + ' > ' + time('dst', f);
    const updates = prefs.map(f => quote(f) + ' = CASE WHEN ' + newer(f) +
      ' THEN EXCLUDED.' + quote(f) + ' ELSE dst.' + quote(f) + ' END');
    const stamps = prefs.map(f => "'" + f + "', GREATEST(" + time('EXCLUDED', f) + ', ' + time('dst', f) + ')');
    updates.push('"fieldTimestamps" = COALESCE(dst."fieldTimestamps", \'{}\'::jsonb) || jsonb_build_object(' + stamps.join(', ') + ')');
    updates.push('"updatedAt" = GREATEST(dst."updatedAt", EXCLUDED."updatedAt")');
    return base + conflict + updates.join(', ') + ' WHERE ' + prefs.map(newer).join(' OR ');
  }
  const updates = fields.filter(f => !keys.includes(f) && !['id', 'userId', 'createdAt'].includes(f))
    .map(f => quote(f) + ' = EXCLUDED.' + quote(f));
  if (!updates.length) return base + ' ON CONFLICT DO NOTHING';
  return base + conflict + updates.join(', ') + ' WHERE EXCLUDED.' + quote(stamp) + ' > dst.' + quote(stamp);
}

type Db = Pick<Prisma.TransactionClient, '$queryRawUnsafe' | '$executeRawUnsafe'>;
type Column = { table_name: string; column_name: string };
type Row = Record<string, any>;
const tables = [...specs.map(s => s.table), 'UserPlaylistItem', 'Channel', 'VideoGroup'];
const optionalLegacyTables = new Set(['UserPlaylist', 'UserPlaylistItem', 'UserNotificationRead']);

@Injectable()
export class LegacyUserLoginRefresh implements OnModuleDestroy {
  private readonly retryPoll = new IdlePollGate();
  private readonly logger = new Logger(LegacyUserLoginRefresh.name);
  private readonly source?: PrismaClient;
  private fields?: Map<string, string[]>;

  constructor(private readonly target: PrismaService) {
    const url = process.env.LEGACY_USER_READ_DATABASE_URL;
    if (process.env.LEGACY_USER_LOGIN_REFRESH_ENABLED === 'true' && url) {
      const parsed = new URL(asReadOnlyPostgresUrl(url));
      parsed.searchParams.set('connection_limit', '2');
      parsed.searchParams.set('connect_timeout', '3');
      this.source = new PrismaClient({ datasources: { db: { url: parsed.toString() } } });
    }
  }

  async onModuleDestroy() {
    await this.source?.$disconnect();
  }

  private async getFields(source: Db, target: Db) {
    if (this.fields) return this.fields;
    const columns = (db: Db) => db.$queryRawUnsafe<Column[]>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND is_generated = 'NEVER' AND is_identity = 'NO'",
    );
    const [a, b] = await Promise.all([columns(source), columns(target)]);
    const fields = new Map<string, string[]>();
    for (const table of tables) {
      const sourceColumns = new Set(a.filter(c => c.table_name === table).map(c => c.column_name));
      if (!sourceColumns.size && optionalLegacyTables.has(table)) {
        fields.set(table, []);
        continue;
      }
      const common = b.filter(c => c.table_name === table && sourceColumns.has(c.column_name) &&
        !(table === 'Video' && c.column_name === 'searchVector') &&
        !(table === 'Channel' && ['syncCursor', 'syncStatus', 'lastSyncedAt', 'noticePending'].includes(c.column_name))
      ).map(c => c.column_name);
      const spec = specs.find(s => s.table === table);
      const required = spec ? [...spec.keys, spec.stamp] : table === 'UserPlaylistItem'
        ? ['id', 'playlistId', 'videoId'] : ['id'];
      if (!required.every(f => common.includes(f))) throw new Error('Incompatible legacy schema');
      fields.set(table, common);
    }
    this.fields = fields;
    return fields;
  }

  // Only verified Google sign-ins create requests. Retries are limited to those accounts.
  @Interval(300_000)
  async pollVerifiedRequests(): Promise<void> {
    if (!this.retryPoll.shouldPoll()) return;
    const startedAt = Date.now();
    this.retryPoll.record(await this.retryVerifiedRequests(), startedAt);
  }

  async retryVerifiedRequests(): Promise<boolean | null> {
    if (!this.source) return null;
    try {
      const pending = await this.target.legacyUserMigrationRequest.findMany({
        where: { nextAttemptAt: { lte: new Date() } }, take: 10,
        include: { user: { select: { email: true } } },
        orderBy: { nextAttemptAt: 'asc' },
      });
      for (const request of pending) await this.refresh(request.userId, request.user.email);
      return pending.length > 0;
    } catch {
      this.logger.warn('Verified legacy migration retry unavailable');
      return null;
    }
  }

  private async complete(userId: string): Promise<void> {
    await this.target.$transaction(async tx => {
      await tx.legacyUserLoginRefresh.upsert({ where: { userId }, create: { userId }, update: {} });
      await tx.legacyUserMigrationRequest.deleteMany({ where: { userId } });
    });
  }

  private async defer(userId: string): Promise<void> {
    const request = await this.target.legacyUserMigrationRequest.findUnique({
      where: { userId }, select: { attempts: true },
    });
    if (!request) return;
    const delay = Math.min(6 * 60 * 60_000, 300_000 * 2 ** Math.min(request.attempts, 7));
    await this.target.legacyUserMigrationRequest.updateMany({
      where: { userId }, data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + delay) },
    });
  }

  // Called after Google verifies the subject and the V2 account exists.
  async refresh(userId: string, email: string): Promise<'ok' | 'blocked' | 'conflict' | 'pending'> {
    if (!this.source) return 'ok';
    try {
      if (await this.target.legacyUserLoginRefresh.findUnique({ where: { userId } })) return 'ok';
      if (await this.target.legacyUserSyncExclusion.findUnique({ where: { userId } })) return 'ok';
      await this.target.legacyUserMigrationRequest.upsert({ where: { userId }, create: { userId }, update: {} });
      const snapshot = await this.source.$transaction(async source => {
        await source.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        const users = await source.$queryRawUnsafe<{ email: string; isBlocked: boolean }[]>(
          'SELECT email, "isBlocked" FROM "User" WHERE id = $1', userId,
        );
        if (!users.length) return { user: null, rows: new Map<string, Row[]>(), fields: null };
        if (users[0].email.trim().toLowerCase() !== email.trim().toLowerCase() || users[0].isBlocked) {
          return { user: users[0], rows: new Map<string, Row[]>(), fields: null };
        }
        const fields = await this.getFields(source, this.target);
        const rows = new Map<string, Row[]>();
        const queries: string[] = [];
        const owners = new Map<string, string>();
        for (const table of tables) {
          if (['UserPlaylistItem', 'Channel', 'VideoGroup'].includes(table)) continue;
          if (!fields.get(table).length) continue;
          const creator = table === 'Video';
          const owned = creator || table === 'ShortCreation' || table === 'ShortRequest';
          const owner = creator ? 'creatorUserId' : table === 'UserPlayback' ? 'userEmail' : 'userId';
          const emailField = creator ? 'creatorEmail' : 'userEmail';
          const analytics = ['AnalyticsEvent', 'UserFeatureSummary', 'DiscoveryNudgeEvent'].includes(table);
          const condition = analytics ? '"userId" = $1 AND "actorId" = \'u:\' || $1'
            : owner === 'userEmail' ? 'lower(trim("userEmail")) = lower($2)'
            : owned ? '(' + quote(owner) + ' = $1 OR (' + quote(owner) + ' IS NULL AND lower(trim(' +
              quote(emailField) + ')) = lower($2)))' +
              (table === 'ShortRequest' ? " AND status::text IN ('PUBLISHED', 'FAILED')" : '')
            : '"userId" = $1';
          owners.set(table, owned ? owner : '');
          queries.push('SELECT ' + "'" + table + "'" + ' AS "tableName", ' +
            "COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) AS data FROM (SELECT " +
            fields.get(table).map(quote).join(', ') + ' FROM ' + quote(table) + ' WHERE ' + condition + ') t');
        }
        if (queries.length) {
          // One source round trip keeps the read-only snapshot fast on remote databases.
          const snapshots = await source.$queryRawUnsafe<{ tableName: string; data: Row[] }[]>(
            queries.join(' UNION ALL '), userId, email,
          );
          for (const { tableName: table, data } of snapshots) {
            const owner = owners.get(table);
            rows.set(table, data.map(row => owner ? { ...row, [owner]: userId }
              : table === 'UserPlayback' ? { ...row, userEmail: email, userId } : row));
          }
        }
        if (fields.get('UserPlaylist').length && fields.get('UserPlaylistItem').length) {
          const items = await source.$queryRawUnsafe<{ data: Row }[]>(
            'SELECT to_jsonb(t) AS data FROM (SELECT ' + fields.get('UserPlaylistItem').map(quote).join(', ') +
            ' FROM "UserPlaylistItem" WHERE "playlistId" IN (SELECT id FROM "UserPlaylist" WHERE "userId" = $1)) t', userId,
          );
          rows.set('UserPlaylistItem', items.map(r => r.data));
        }
        // Copy only catalog parents referenced by this user's subscriptions or owned videos.
        const channelIds = [...new Set([
          ...(rows.get('ChannelSubscription') || []).map(r => r.channelId),
          ...(rows.get('Video') || []).map(r => r.channelId),
        ].filter(Boolean))];
        const groupIds = [...new Set((rows.get('Video') || []).map(r => r.groupId).filter(Boolean))];
        for (const [table, ids] of [['Channel', channelIds], ['VideoGroup', groupIds]] as [string, string[]][]) {
          if (!ids.length) continue;
          const data = await source.$queryRawUnsafe<{ data: Row }[]>(
            'SELECT to_jsonb(t) AS data FROM (SELECT ' + fields.get(table).map(quote).join(', ') +
            ' FROM ' + quote(table) + ' WHERE id = ANY($1::text[])) t', ids,
          );
          rows.set(table, data.map(r => r.data));
        }
        return { user: users[0], rows, fields };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60000, maxWait: 10000 });
      if (snapshot.user && snapshot.user.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
        await this.target.legacyUserMigrationRequest.deleteMany({ where: { userId } });
        return 'conflict';
      }
      if (snapshot.user?.isBlocked) {
        await this.target.user.updateMany({ where: { id: userId }, data: { isBlocked: true } });
        await this.target.legacyUserMigrationRequest.deleteMany({ where: { userId } });
        return 'blocked';
      }
      if (!snapshot.user) {
        await this.complete(userId);
        return 'ok';
      }
      const migrated = await this.target.$transaction(async tx => {
        const locks = await tx.$queryRawUnsafe<{ acquired: boolean }[]>(
          'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 724193862)) AS acquired', userId,
        );
        if (!locks[0].acquired) {
          await tx.legacyUserMigrationRequest.updateMany({ where: { userId }, data: { nextAttemptAt: new Date(Date.now() + 60_000) } });
          return false;
        }
        const excluded = await tx.legacyUserSyncExclusion.findUnique({ where: { userId } });
        if (excluded) { await tx.legacyUserMigrationRequest.deleteMany({ where: { userId } }); return true; }
        if (await tx.legacyUserLoginRefresh.findUnique({ where: { userId } })) return true;
        for (const table of ['Channel', 'VideoGroup']) {
          const rows = snapshot.rows.get(table) || [];
          if (!rows.length) continue;
          const names = snapshot.fields.get(table).map(quote).join(', ');
          await tx.$executeRawUnsafe('INSERT INTO ' + quote(table) + ' (' + names + ') SELECT ' + names +
            ' FROM jsonb_populate_recordset(NULL::' + quote(table) + ', $1::jsonb) ON CONFLICT DO NOTHING',
            JSON.stringify(rows));
        }
        for (const spec of specs) {
          const rows = snapshot.rows.get(spec.table) || [];
          if (!rows.length) continue;
          const fields = snapshot.fields.get(spec.table);
          const statement = legacyUpsertSql(spec.table, fields, spec.keys, spec.stamp);
          if (spec.table === 'UserPlaylist') {
            for (const row of rows) {
              const existing = await tx.$queryRawUnsafe<{ userId: string }[]>(
                'SELECT "userId" FROM "UserPlaylist" WHERE id = $1 FOR UPDATE', row.id,
              );
              if (existing.length && existing[0].userId !== userId) throw new Error('Playlist ownership conflict');
              const changed = await tx.$executeRawUnsafe(statement, JSON.stringify([row]));
              if (!changed) continue;
              await tx.$executeRawUnsafe('DELETE FROM "UserPlaylistItem" WHERE "playlistId" = $1', row.id);
              const items = (snapshot.rows.get('UserPlaylistItem') || []).filter(i => i.playlistId === row.id);
              if (items.length) {
                const names = snapshot.fields.get('UserPlaylistItem').map(quote).join(', ');
                await tx.$executeRawUnsafe('INSERT INTO "UserPlaylistItem" (' + names + ') SELECT ' + names +
                  ' FROM jsonb_populate_recordset(NULL::"UserPlaylistItem", $1::jsonb)', JSON.stringify(items));
              }
            }
          } else {
            for (let i = 0; i < rows.length; i += 500) {
              await tx.$executeRawUnsafe(statement, JSON.stringify(rows.slice(i, i + 500)));
            }
          }
        }
        await tx.legacyUserLoginRefresh.create({ data: { userId } });
        await tx.legacyUserMigrationRequest.deleteMany({ where: { userId } });
        return true;
      }, { timeout: 15000, maxWait: 3000 });
      if (!migrated) return 'pending';
    } catch {
      this.logger.warn('Legacy login refresh unavailable; verified request will be retried');
      try { await this.defer(userId); } catch { /* The next sign-in can enqueue again. */ }
      return 'pending';
    }
    return 'ok';
  }
}

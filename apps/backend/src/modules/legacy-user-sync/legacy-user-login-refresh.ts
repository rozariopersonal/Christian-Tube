import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asReadOnlyPostgresUrl } from '../prisma/read-only-postgres-url';

const specs = [
  { table: 'ChannelSubscription', keys: ['userId', 'channelId'], stamp: 'clientUpdatedAt' },
  { table: 'UserPreference', keys: ['userId'], stamp: 'updatedAt' },
  { table: 'UserWatchItem', keys: ['userId', 'itemType', 'itemId'], stamp: 'clientUpdatedAt' },
  { table: 'UserItem', keys: ['userId', 'id'], stamp: 'clientUpdatedAt' },
  { table: 'UserPlayback', keys: ['userEmail', 'mediaType'], stamp: 'updatedAt' },
  { table: 'UserPlaylist', keys: ['id'], stamp: 'clientUpdatedAt' },
  { table: 'UserNotificationRead', keys: ['userId', 'videoId'], stamp: 'readAt' },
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
  const base = 'INSERT INTO ' + quote(table) + ' AS dst (' + names + ') SELECT ' + names +
    ' FROM jsonb_populate_recordset(NULL::' + quote(table) + ', $1::jsonb)';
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
const tables = [...specs.map(s => s.table), 'UserPlaylistItem'];

@Injectable()
export class LegacyUserLoginRefresh implements OnModuleDestroy {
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
      const common = b.filter(c => c.table_name === table && sourceColumns.has(c.column_name)).map(c => c.column_name);
      const spec = specs.find(s => s.table === table);
      const required = spec ? [...spec.keys, spec.stamp] : ['id', 'playlistId', 'videoId'];
      if (!required.every(f => common.includes(f))) throw new Error('Incompatible legacy schema');
      fields.set(table, common);
    }
    this.fields = fields;
    return fields;
  }

  // Called after Google verifies the subject and the V2 account exists.
  // A busy importer or unavailable legacy database leaves the receipt absent for retry.
  async refresh(userId: string, email: string): Promise<'ok' | 'blocked' | 'conflict'> {
    if (!this.source) return 'ok';
    try {
      if (await this.target.legacyUserLoginRefresh.findUnique({ where: { userId } })) return 'ok';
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
        for (const table of tables) {
          if (table === 'UserPlaylistItem') continue;
          const owner = table === 'UserPlayback' ? 'userEmail' : 'userId';
          const condition = owner === 'userEmail' ? 'lower(trim("userEmail")) = lower($1)' : '"userId" = $1';
          const data = await source.$queryRawUnsafe<{ data: Row }[]>(
            'SELECT to_jsonb(t) AS data FROM (SELECT ' + fields.get(table).map(quote).join(', ') +
            ' FROM ' + quote(table) + ' WHERE ' + condition + ') t', owner === 'userEmail' ? email : userId,
          );
          rows.set(table, data.map(r => r.data));
        }
        const items = await source.$queryRawUnsafe<{ data: Row }[]>(
          'SELECT to_jsonb(t) AS data FROM (SELECT ' + fields.get('UserPlaylistItem').map(quote).join(', ') +
          ' FROM "UserPlaylistItem" WHERE "playlistId" IN (SELECT id FROM "UserPlaylist" WHERE "userId" = $1)) t', userId,
        );
        rows.set('UserPlaylistItem', items.map(r => r.data));
        return { user: users[0], rows, fields };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 10000 });
      if (snapshot.user && snapshot.user.email.trim().toLowerCase() !== email.trim().toLowerCase()) return 'conflict';
      if (snapshot.user?.isBlocked) {
        await this.target.user.updateMany({ where: { id: userId }, data: { isBlocked: true } });
        return 'blocked';
      }
      if (!snapshot.user) return 'ok';
      await this.target.$transaction(async tx => {
        const locks = await tx.$queryRawUnsafe<{ acquired: boolean }[]>(
          'SELECT pg_try_advisory_xact_lock(724193862) AS acquired',
        );
        if (!locks[0].acquired) return;
        const excluded = await tx.legacyUserSyncExclusion.findUnique({ where: { userId } });
        if (excluded) return;
        if (await tx.legacyUserLoginRefresh.findUnique({ where: { userId } })) return;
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
      }, { timeout: 15000, maxWait: 3000 });
    } catch {
      this.logger.warn('Legacy login refresh unavailable; scheduled sync will retry');
    }
    return 'ok';
  }
}

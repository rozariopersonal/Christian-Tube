const { preferenceConflict, microfeedCountersSql } = require('./migration-conflicts.cjs');
/**
 * Migrate production records from v1 to v2. Dry-run unless explicitly approved.
 * Source reads use a consistent, read-only transaction. Target writes are
 * committed per batch and can be retried. Credentials are supplied via env.
 */
const specs = [
  { table: 'User', keys: ['id'] },
  { table: 'Channel', keys: ['id'] },
  { table: 'VideoGroup', keys: ['id'] },
  { table: 'Video', keys: ['id'], exclude: ['searchVector'] },
  { table: 'AudioSeries', keys: ['id'] },
  { table: 'AudioTrack', keys: ['id'] },
  { table: 'VideoPipelineStatus', keys: ['videoId'] },
  { table: 'Transcription', keys: ['videoId'] },
  { table: 'VideoIdea', keys: ['id'] },
  { table: 'VideoChunk', keys: ['videoId', 'seq'], cursor: ['id'], exclude: ['id'] },
  { table: 'OnlineBibleChapter', keys: ['versionId', 'bookNumber', 'chapter'], cursor: ['id'], exclude: ['id'] },
  { table: 'MicroFeedItem', keys: ['id'], microfeed: true },
  { table: 'ChannelRequest', keys: ['id'] },
  { table: 'DailyQuotaLog', keys: ['date'] },
  { table: 'ChannelSubscription', keys: ['userId', 'channelId'], cursor: ['id'], newer: 'clientUpdatedAt' },
  { table: 'UserPreference', keys: ['userId'], cursor: ['id'], newer: 'updatedAt' },
  { table: 'UserWatchItem', keys: ['userId', 'itemType', 'itemId'], cursor: ['id'], newer: 'clientUpdatedAt' },
  { table: 'UserItem', keys: ['userId', 'id'], newer: 'clientUpdatedAt' },
  { table: 'UserPlayback', keys: ['userEmail', 'mediaType'], cursor: ['id'], newer: 'updatedAt' },
  { table: 'UserPlaylist', keys: ['id'], newer: 'clientUpdatedAt' },
  { table: 'UserPlaylistItem', keys: ['playlistId', 'videoId'], cursor: ['id'] },
  { table: 'UserNotificationRead', keys: ['userId', 'videoId'], cursor: ['id'] },
  { table: 'ShortCreation', keys: ['id'] },
  { table: 'ShortRequest', keys: ['id'], filter: '"status"::text IN (\'PUBLISHED\', \'FAILED\')' },
  { table: 'AnalyticsEvent', keys: ['id'] },
];

// Sessions, push tokens and local worker state cannot safely be transferred.
const userScope = new Set([
  'User', 'Channel', 'VideoGroup', 'Video', 'ChannelSubscription', 'UserPreference',
  'UserWatchItem', 'UserItem', 'UserPlayback', 'UserPlaylist', 'UserPlaylistItem',
  'UserNotificationRead', 'ShortCreation', 'ShortRequest', 'AnalyticsEvent',
]);

const excludedTables = new Set([
  // Derived sentence rows are superseded by timestamped transcripts and Upstash chunks.
  'VideoSentence',
  '_prisma_migrations', 'UserSession', 'WebSession', 'UserDeviceToken',
  'local_dirty_videos', 'local_deleted_audio_tracks', 'processor_sync_state',
]);
const quote = value => '"' + value.replace(/"/g, '""') + '"';

function validateEndpoints(env) {
  if (!env.SOURCE_DATABASE_URL || !env.DATABASE_URL || !env.PROD_V2_MIGRATION_HOST) {
    throw new Error('Source, target and approved target host are required');
  }
  const source = new URL(env.SOURCE_DATABASE_URL);
  const target = new URL(env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(source.protocol) ||
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      target.hostname !== env.PROD_V2_MIGRATION_HOST || source.hostname === target.hostname) {
    throw new Error('Expected distinct PostgreSQL hosts and the approved target host');
  }
}

function planFields(spec, sourceColumns, targetColumns) {
  const source = new Set(sourceColumns.map(c => c.column_name));
  const excluded = new Set(spec.exclude || []);
  const fields = targetColumns.filter(c => source.has(c.column_name) &&
    !excluded.has(c.column_name) && c.is_generated !== 'ALWAYS' && c.is_identity !== 'YES')
    .map(c => c.column_name);
  const required = targetColumns.filter(c => c.is_nullable === 'NO' && !c.column_default &&
    c.is_generated !== 'ALWAYS' && c.is_identity !== 'YES' && !excluded.has(c.column_name));
  if (required.some(c => !fields.includes(c.column_name)) ||
      [...spec.keys, ...(spec.cursor || spec.keys)].some(k => !source.has(k)) ||
      spec.keys.some(k => !fields.includes(k) || targetColumns.find(c => c.column_name === k).is_nullable !== 'NO')) {
    throw new Error('Incompatible schema for ' + spec.table);
  }
  return fields;
}

function insertSql(spec, fields) {
  const table = quote(spec.table);
  const names = fields.map(quote).join(', ');
  const values = fields.map(f => 'x.' + quote(f)).join(', ');
  const keys = spec.keys.map(quote).join(', ');
  let conflict = ' ON CONFLICT DO NOTHING';
  if (spec.table === 'User') {
    conflict = ' ON CONFLICT (id) DO UPDATE SET "isBlocked" = true' +
      ' WHERE EXCLUDED."isBlocked" AND NOT dst."isBlocked"';
  } else if (spec.table === 'UserPreference') {
    conflict = preferenceConflict(fields);
  } else if (spec.newer) {
    if (!fields.includes(spec.newer)) throw new Error('Missing timestamp for ' + spec.table);
    const updates = fields.filter(f => !spec.keys.includes(f) && f !== 'id' && f !== 'createdAt')
      .map(f => quote(f) + ' = EXCLUDED.' + quote(f)).join(', ');
    conflict = ' ON CONFLICT (' + keys + ') DO UPDATE SET ' + updates +
      ' WHERE EXCLUDED.' + quote(spec.newer) + ' > dst.' + quote(spec.newer);
  }
  if (spec.microfeed) {
    return 'INSERT INTO ' + table + ' AS dst (' + names + ') SELECT ' + values +
      ' FROM jsonb_populate_recordset(NULL::' + table + ', $1::jsonb) x' +
      ' WHERE NOT EXISTS (SELECT 1 FROM ' + table + ' m WHERE m.engine = x.engine' +
      ' AND m."referenceLabel" = x."referenceLabel" AND m.translation = x.translation)' + conflict;
  }
  const missing = !spec.newer && spec.table !== 'User'
    ? ' WHERE NOT EXISTS (SELECT 1 FROM ' + table + ' existing WHERE ' +
      spec.keys.map(k => 'existing.' + quote(k) + ' = x.' + quote(k)).join(' AND ') + ')'
    : '';
  return 'INSERT INTO ' + table + ' AS dst (' + names + ') SELECT ' + values +
    ' FROM jsonb_populate_recordset(NULL::' + table + ', $1::jsonb) x' + missing + conflict;
}

function matchSql(spec) {
  const table = quote(spec.table);
  const keys = spec.microfeed ? ['engine', 'referenceLabel', 'translation'] : spec.keys;
  return 'SELECT count(*)::int AS n FROM jsonb_populate_recordset(NULL::' + table +
    ', $1::jsonb) x WHERE EXISTS (SELECT 1 FROM ' + table + ' dst WHERE ' +
    keys.map(k => 'dst.' + quote(k) + ' = x.' + quote(k)).join(' AND ') + ')';
}

function validateIdentities(sourceUsers, targetUsers) {
  const byId = new Map(targetUsers.map(u => [u.id, u.email.trim().toLowerCase()]));
  const byEmail = new Map(targetUsers.map(u => [u.email.trim().toLowerCase(), u.id]));
  const seen = new Map();
  for (const user of sourceUsers) {
    const email = user.email.trim().toLowerCase();
    if (!email || (byId.has(user.id) && byId.get(user.id) !== email) ||
        (byEmail.has(email) && byEmail.get(email) !== user.id) ||
        (seen.has(email) && seen.get(email) !== user.id)) {
      throw new Error('Account identity conflict requires manual review');
    }
    seen.set(email, user.id);
  }
}

async function writeBatch(target, spec, fields, rows) {
  const payload = '[' + rows.map(r => r.data).join(',') + ']';
  try {
    const changed = await target.$executeRawUnsafe(insertSql(spec, fields), payload);
    if (spec.microfeed) await target.$executeRawUnsafe(microfeedCountersSql(), payload);
    const [matched] = await target.$queryRawUnsafe(matchSql(spec), payload);
    if (matched.n !== rows.length) throw new Error('Unmatched records');
    return changed;
  } catch (error) {
    const code = error.meta?.code || error.code || error.name;
    throw new Error('Target batch failed in ' + spec.table + ' (' + code + ')');
  }
}

async function run(env) {
  validateEndpoints(env);
  const { PrismaClient } = require('@prisma/client');
  const source = new PrismaClient({ datasources: { db: { url: env.SOURCE_DATABASE_URL } } });
  const target = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  const apply = env.PROD_V2_MIGRATION_APPLY === 'true';
  const scope = env.PROD_V2_MIGRATION_SCOPE || 'all';
  if (!['all', 'users'].includes(scope)) throw new Error('Invalid migration scope');
  try {
    await source.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      const columns = db => db.$queryRawUnsafe(
        "SELECT table_name, column_name, is_nullable, column_default, is_generated, is_identity " +
        "FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position",
      );
      const [sc, tc] = await Promise.all([columns(tx), columns(target)]);
      const group = rows => {
        const result = new Map();
        for (const row of rows) {
          if (!result.has(row.table_name)) result.set(row.table_name, []);
          result.get(row.table_name).push(row);
        }
        return result;
      };
      const sm = group(sc), tm = group(tc);
      const known = new Set([...specs.map(s => s.table), ...excludedTables]);
      for (const table of sm.keys()) {
        if (known.has(table)) continue;
        const [count] = await tx.$queryRawUnsafe('SELECT count(*)::int AS n FROM ' + quote(table));
        if (count.n) throw new Error('Unclassified source table: ' + table);
      }
      const plans = [];
      for (const spec of specs) {
        if (!sm.has(spec.table) || (scope === 'users' && !userScope.has(spec.table))) continue;
        if (!tm.has(spec.table)) throw new Error('Missing target table: ' + spec.table);
        const fields = planFields(spec, sm.get(spec.table), tm.get(spec.table));
        plans.push({ spec, fields });
      }
      const users = db => db.$queryRawUnsafe('SELECT id, email FROM "User"');
      validateIdentities(await users(tx), await users(target));
      console.log(apply ? 'Apply mode' : 'Dry run');
      for (const {spec: baseSpec, fields} of plans) {
        const spec = { ...baseSpec };
        if (scope === 'users' && spec.table === 'Video') {
          spec.filter = '("creatorUserId" IS NOT NULL OR "sourceVideoId" IS NOT NULL)';
        }
        const table = quote(spec.table);
        const filter = spec.filter ? ' WHERE ' + spec.filter : '';
        const [count] = await tx.$queryRawUnsafe('SELECT count(*)::int AS n FROM ' + table + filter);
        if (!apply) {
          console.log(spec.table + ': ' + count.n + ' source rows');
          continue;
        }
        const cursorKeys = spec.cursor || spec.keys;
        const selected = [...new Set([...fields, ...cursorKeys])].map(quote).join(', ');
        const cursorExpr = cursorKeys.map(k => quote(k) + '::text').join(', ');
        const after = cursorKeys.map((_, i) => '$' + (i + 1) + '::text').join(', ');
        const where = (spec.filter ? '(' + spec.filter + ') AND ' : '') +
          '($1::text IS NULL OR ROW(' + cursorExpr + ') > ROW(' + after + '))';
        const query = 'SELECT to_jsonb(t)::text AS data, ARRAY[' +
          cursorKeys.map(k => 't.' + quote(k) + '::text').join(', ') + '] AS cursor FROM (' +
          'SELECT ' + selected + ' FROM ' + table + ' WHERE ' + where +
          ' ORDER BY ' + cursorExpr + ' LIMIT 500) t';
        // Existing catalog IDs already belong to v2. Transfer only missing IDs.
        if (spec.keys.length === 1 && spec.keys[0] === 'id' && !spec.cursor &&
            !spec.newer && !spec.microfeed && spec.table !== 'User') {
          let last = null, processed = 0, changed = 0;
          const condition = spec.filter ? '(' + spec.filter + ') AND ' : '';
          while (true) {
            const ids = await tx.$queryRawUnsafe('SELECT id::text AS id FROM ' + table +
              ' WHERE ' + condition + '($1::text IS NULL OR id::text > $1::text) ORDER BY id::text LIMIT 500', last);
            if (!ids.length) break;
            const existing = await target.$queryRawUnsafe('SELECT id::text AS id FROM ' + table +
              ' WHERE id::text IN (SELECT jsonb_array_elements_text($1::jsonb))', JSON.stringify(ids.map(r => r.id)));
            const present = new Set(existing.map(r => r.id));
            const missing = ids.map(r => r.id).filter(id => !present.has(id));
            if (missing.length) {
              const rows = await tx.$queryRawUnsafe('SELECT to_jsonb(t)::text AS data FROM (SELECT ' + selected +
                ' FROM ' + table + ' WHERE id::text IN (SELECT jsonb_array_elements_text($1::jsonb))) t', JSON.stringify(missing));
              if (rows.length !== missing.length) throw new Error('Source key mismatch in ' + spec.table);
              changed += await writeBatch(target, spec, fields, rows);
            }
            processed += ids.length;
            last = ids[ids.length - 1].id;
          }
          console.log(spec.table + ': ' + processed + ' verified, ' + changed + ' inserted');
          continue;
        }
        let cursor = cursorKeys.map(() => null), processed = 0, changed = 0;
        while (true) {
          const rows = await tx.$queryRawUnsafe(query, ...cursor);
          if (!rows.length) break;
          const result = await writeBatch(target, spec, fields, rows);
          changed += result;
          processed += rows.length;
          cursor = rows[rows.length - 1].cursor;
        }
        if (spec.table === 'User') validateIdentities(await users(tx), await users(target));
        console.log(spec.table + ': ' + processed + ' verified, ' + changed + ' inserted or updated');
      }
    }, { isolationLevel: 'RepeatableRead', timeout: 1800000, maxWait: 30000 });
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}

module.exports = { specs, validateEndpoints, planFields, insertSql, matchSql, validateIdentities, run };
if (require.main === module) {
  run(process.env).catch(error => {
    // Prisma errors can contain SQL parameters and connection details.
    console.error(error.name === 'Error' ? error.message : 'Migration failed: ' + (error.code || error.name));
    process.exitCode = 1;
  });
}

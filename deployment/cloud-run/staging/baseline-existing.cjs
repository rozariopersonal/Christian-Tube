/* One-time baseline for the existing Alpha/Beta databases. Run in the migrator
 * image from /app/apps/backend. Dry-run is the default. */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { applyStagingConfig } = require('../dist/staging-cloud-run-bootstrap.js');

async function main() {
  applyStagingConfig(process.env.STAGING_ENV_JSON, process.env);
  process.env.DATABASE_URL = process.env.DIRECT_URL;
  const cli = require.resolve('prisma/build/index.js');
  const args = ['--schema=prisma/schema.prisma'];
  const migrations = fs.readdirSync('prisma/migrations', { withFileTypes: true })
    .filter(e => e.isDirectory()).map(e => e.name).sort();
  if (migrations.length !== 28 || migrations.at(-1) !== '20261222020000_native_video_tray') {
    throw new Error('Unexpected migration set');
  }
  const diff = execFileSync(process.execPath, [cli, 'migrate', 'diff',
    '--from-schema-datasource', 'prisma/schema.prisma',
    '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
    { encoding: 'utf8', env: process.env }).trim();
  const allowedDiff = /^-- DropIndex\s+DROP INDEX "VideoChunk_embedding_hnsw_idx";$/;
  if (!allowedDiff.test(diff) && diff !== '-- This is an empty migration.') {
    throw new Error('Database schema differs from the staging model');
  }
  const db = new PrismaClient();
  let applied = new Set();
  try {
    const history = await db.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_name='_prisma_migrations'");
    const conflicts = await db.$queryRawUnsafe(
      'SELECT count(*)::int AS n FROM "UserWatchItem" a JOIN "UserWatchItem" b ON a."userId"=b."userId" AND a."itemId"=b."itemId" WHERE (a."itemType"=\'liked_video\' AND b."itemType"=\'favourite_video\') OR (a."itemType"=\'liked_short\' AND b."itemType"=\'favourite_short\')');
    const search = await db.$queryRawUnsafe(
      'SELECT count(*)::int AS n FROM "Video" WHERE "searchVector" IS NULL');
    const triggers = await db.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='video_search_vector_trg' AND NOT tgisinternal");
    const indexes = await db.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM pg_indexes WHERE indexname IN ('Video_searchVector_idx','Video_title_trgm_idx','Video_channelName_trgm_idx')");
    if (conflicts[0].n || search[0].n || triggers[0].n !== 1 || indexes[0].n !== 3) {
      throw new Error('Baseline preconditions failed; inspect database before continuing');
    }
    if (history[0].n) {
      const rows = await db.$queryRawUnsafe('SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations"');
      for (const row of rows) {
        if (!migrations.includes(row.migration_name) || !row.finished_at || row.rolled_back_at || applied.has(row.migration_name)) {
          throw new Error('Unexpected migration history');
        }
        const sql = fs.readFileSync(path.join('prisma/migrations', row.migration_name, 'migration.sql'), 'utf8');
        const hashes = [sql, sql.replace(/\r\n/g, '\n'), sql.replace(/\r?\n/g, '\r\n')]
          .map(value => createHash('sha256').update(value).digest('hex'));
        if (!hashes.includes(row.checksum)) throw new Error('Migration checksum mismatch');
        applied.add(row.migration_name);
      }
    }
  } finally { await db.$disconnect(); }
  if (process.argv[2] !== '--apply' || process.env.STAGING_BASELINE_APPLY !== 'true') {
    console.log('Baseline preflight passed; no changes made');
    return;
  }
  const execute = (command, input) => {
    const result = spawnSync(process.execPath, [cli, ...command, ...args], {
      env: process.env, input, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
    });
    if (result.status !== 0) {
      const detail = (result.stderr || result.stdout || '').replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[redacted]').slice(-1200);
      throw new Error('Prisma command failed: ' + command.slice(0, 2).join(' ') + ' ' + detail);
    }
  };
  const rename = fs.readFileSync(path.join('prisma/migrations', '20261206000000_rename_liked_to_favourite', 'migration.sql'), 'utf8');
  // Lock and reject conflicts so the historical migration cannot delete rows.
  const sql = `BEGIN;
    LOCK TABLE "UserWatchItem" IN SHARE ROW EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "UserWatchItem" a JOIN "UserWatchItem" b
        ON a."userId"=b."userId" AND a."itemId"=b."itemId"
        WHERE (a."itemType"='liked_video' AND b."itemType"='favourite_video')
           OR (a."itemType"='liked_short' AND b."itemType"='favourite_short'))
      THEN RAISE EXCEPTION 'Conflicting legacy rows'; END IF;
    END $$;
    ${rename}
    COMMIT;`;
  execute(['db', 'execute', '--stdin'], sql);
  for (const name of migrations) {
    if (applied.has(name)) continue;
    for (let attempt = 0; ; attempt++) {
      try {
        execute(['migrate', 'resolve', '--applied', name]);
        break;
      } catch (error) {
        if (attempt >= 2 || !/P1001|P1002|P1017|P1008/.test(error.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, 3000 * (attempt + 1)));
      }
    }
  }
  execute(['migrate', 'status']);
  console.log('Existing staging schema baselined successfully');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

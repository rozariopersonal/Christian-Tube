/**
 * One-time initialization for an empty production v2 database.
 * Run from apps/backend after reviewing the schema and migration history.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

async function main() {
  if (process.env.PROD_V2_BOOTSTRAP_EMPTY !== 'true' || !process.env.DATABASE_URL ||
      !process.env.PROD_V2_BOOTSTRAP_HOST) {
    throw new Error('Explicit empty-database approval and expected host are required');
  }
  const url = new URL(process.env.DATABASE_URL);
  if (url.hostname !== process.env.PROD_V2_BOOTSTRAP_HOST) {
    throw new Error('Database host does not match the approved host');
  }
  const db = new PrismaClient();
  try {
    const tables = await db.$queryRawUnsafe(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    );
    if (tables.length) throw new Error('Database is not empty; refusing initialization');
    await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS vector');
    await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  } finally {
    await db.$disconnect();
  }
  const cli = require.resolve('prisma/build/index.js');
  function prisma(args) {
    const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit', env: process.env });
    if (result.status !== 0) throw new Error('Prisma command failed: ' + args.slice(0, 2).join(' '));
  }
  // The preceding checks require every public table to be empty.
  prisma(['db', 'push', '--skip-generate', '--accept-data-loss']);
  prisma(['db', 'execute', '--file',
    'prisma/migrations/20260923000000_enable_pg_trgm_audio_fuzzy_search/migration.sql',
    '--schema', 'prisma/schema.prisma']);
  const migrations = fs.readdirSync(path.join('prisma', 'migrations'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  for (const migration of migrations) prisma(['migrate', 'resolve', '--applied', migration]);
  prisma(['migrate', 'deploy']);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

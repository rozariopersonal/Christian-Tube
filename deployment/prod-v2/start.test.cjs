const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validateMigrationUrls } = require('./validate-migration-url.cjs');

const pooled = 'postgresql://user:pass@ep-example-pooler.region.aws.neon.tech/db?schema=public';
const direct = 'postgresql://user:pass@ep-example.region.aws.neon.tech/db?sslmode=require';

test('accepts matching Neon and local connections', () => {
  assert.doesNotThrow(() => validateMigrationUrls(pooled, direct));
  assert.doesNotThrow(() => validateMigrationUrls('postgres://localhost/db', 'postgres://localhost:5432/db'));
});

test('rejects invalid, pooled and mismatched migration connections', () => {
  for (const [database, migration] of [
    [undefined, direct], [pooled, 'invalid'], ['https://example/db', direct],
    [pooled, pooled], [pooled, direct.replace('ep-example.', 'ep-other.')],
    [pooled, direct.replace('/db?', '/other?')], [pooled, direct + '&schema=other'],
    [pooled, direct.replace('/db?', ':6543/db?')],
  ]) {
    assert.throws(() => validateMigrationUrls(database, migration));
  }
});

test('accepts only the explicitly approved Prisma database identity', () => {
  const pooled = 'postgres://project:secret@pooled.db.prisma.io:5432/postgres?sslmode=require';
  const direct = 'postgres://project:secret@db.prisma.io:5432/postgres?sslmode=require';
  assert.doesNotThrow(() => validateMigrationUrls(pooled, direct, 'project'));
  assert.throws(() => validateMigrationUrls(pooled, direct, 'other'));
  assert.throws(() => validateMigrationUrls(direct, direct, 'project'));
  assert.throws(() => validateMigrationUrls(pooled, direct.replace('project:', 'other:'), 'project'));
});

test('runs migrations on the direct connection and the app on the pooled connection',
  { skip: process.platform === 'win32' }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prod-v2-start-'));
    try {
      fs.mkdirSync(path.join(dir, 'dist'));
      fs.writeFileSync(path.join(dir, 'dist/main.js'), 'console.log("app=" + process.env.DATABASE_URL)');
      fs.writeFileSync(path.join(dir, 'npx'), '#!/bin/sh\nprintf "migration=%s args=%s\\n" "$DATABASE_URL" "$*"\n', { mode: 0o755 });
      const result = spawnSync('sh', [path.join(__dirname, 'start.sh')], {
        cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH,
          PRODUCTION_GENERATION: 'v2', PROD_V2_MIGRATIONS_READY: 'true', AUTH_JWT_KEYS: 'test',
          DATABASE_URL: pooled, DIRECT_URL: direct },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /args=prisma migrate deploy/);
      assert.ok(result.stdout.includes('migration=' + direct));
      assert.ok(result.stdout.includes('app=' + pooled));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

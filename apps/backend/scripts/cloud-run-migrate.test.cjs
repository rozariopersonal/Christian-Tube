const test = require('node:test');
const assert = require('node:assert/strict');
const { migrate } = require('./cloud-run-migrate.cjs');

const env = {
  DATABASE_URL: 'postgresql://owner:password@ep-test-pooler.example.neon.tech/db?sslmode=require',
  DIRECT_URL: 'postgresql://owner:password@ep-test.example.neon.tech/db?sslmode=require',
};

test('validates the database before running migrations on the direct connection', () => {
  const result = migrate(env, (args, childEnv) => ({ args, childEnv }));
  assert.deepEqual(result.args, ['migrate', 'deploy', '--schema=prisma/schema.prisma']);
  assert.equal(result.childEnv.DATABASE_URL, env.DIRECT_URL);
  assert.equal(env.DATABASE_URL.includes('pooler'), true);
  assert.throws(() => migrate({ ...env, DIRECT_URL: 'postgresql://owner:password@other.example/db' },
    () => assert.fail('must not run')));
});

test('supports a read-only migration status check', () => {
  const args = migrate({ ...env, CLOUD_RUN_MIGRATION_CHECK_ONLY: 'true' }, args => args);
  assert.deepEqual(args, ['migrate', 'status', '--schema=prisma/schema.prisma']);
});

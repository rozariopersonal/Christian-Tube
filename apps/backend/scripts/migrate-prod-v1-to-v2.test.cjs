const test = require('node:test');
const assert = require('node:assert/strict');
const {
  specs, validateEndpoints, validateIdentities, planFields, insertSql, matchSql,
} = require('./migrate-prod-v1-to-v2.cjs');
const { preferenceConflict, microfeedCountersSql } = require('./migration-conflicts.cjs');

const column = (column_name, extra = {}) => ({
  column_name, is_nullable: 'NO', column_default: null,
  is_generated: 'NEVER', is_identity: 'NO', ...extra,
});

test('does not migrate obsolete sentence rows to production V2', () => {
  assert.equal(specs.some(spec => spec.table === 'VideoSentence'), false);
});

test('requires distinct, explicitly approved database hosts', () => {
  const env = {
    SOURCE_DATABASE_URL: 'postgresql://user:pass@old.example/db',
    DATABASE_URL: 'postgresql://user:pass@new.example/db',
    PROD_V2_MIGRATION_HOST: 'new.example',
  };
  assert.doesNotThrow(() => validateEndpoints(env));
  assert.throws(() => validateEndpoints({ ...env, PROD_V2_MIGRATION_HOST: 'old.example' }));
  assert.throws(() => validateEndpoints({ ...env, SOURCE_DATABASE_URL: env.DATABASE_URL }));
  assert.throws(() => validateEndpoints({}));
});

test('rejects ambiguous account identities', () => {
  assert.doesNotThrow(() => validateIdentities([{ id: 'a', email: ' A@EXAMPLE.COM ' }],
    [{ id: 'a', email: 'a@example.com' }]));
  assert.throws(() => validateIdentities([{ id: 'a', email: 'a@example.com' }],
    [{ id: 'b', email: 'a@example.com' }]));
  assert.throws(() => validateIdentities([{ id: 'a', email: 'a@example.com' }],
    [{ id: 'a', email: 'b@example.com' }]));
  assert.throws(() => validateIdentities([{ id: 'a', email: 'x' }, { id: 'b', email: 'X' }], []));
});

test('schema planning omits generated fields and rejects missing required keys', () => {
  const spec = { table: 'Example', keys: ['id'], exclude: ['vector'] };
  const source = [column('id'), column('vector'), column('computed')];
  const target = [column('id'), column('vector', { is_nullable: 'YES' }),
    column('computed', { is_generated: 'ALWAYS' })];
  assert.deepEqual(planFields(spec, source, target), ['id']);
  assert.throws(() => planFields(spec, source, [...target, column('required')]));
  assert.throws(() => planFields(spec, source, [column('id', { is_nullable: 'YES' })]));
});

test('SQL preserves newer target data and blocks unsafe account changes', () => {
  const user = insertSql({ table: 'User', keys: ['id'] }, ['id', 'email', 'isBlocked']);
  assert.match(user, /EXCLUDED\."isBlocked" AND NOT dst\."isBlocked"/);
  const watch = insertSql({ table: 'UserWatchItem', keys: ['userId', 'itemType', 'itemId'],
    newer: 'clientUpdatedAt' }, ['id', 'userId', 'itemType', 'itemId', 'isDeleted', 'clientUpdatedAt']);
  assert.match(watch, /EXCLUDED\."clientUpdatedAt" > dst\."clientUpdatedAt"/);
  assert.doesNotMatch(watch, /"id" = EXCLUDED/);
  assert.match(preferenceConflict(['languages', 'themeMode']), /fieldTimestamps/);
  assert.match(preferenceConflict(['languages']), /WHERE/);
  assert.match(microfeedCountersSql(), /GREATEST/);
  const catalog = insertSql({ table: 'Video', keys: ['id'] }, ['id', 'title']);
  assert.match(catalog, /WHERE NOT EXISTS/);
  assert.match(matchSql({ table: 'UserItem', keys: ['userId', 'id'] }), /dst\."userId" = x\."userId"/);
});

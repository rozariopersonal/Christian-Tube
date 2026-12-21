const test = require('node:test');
const assert = require('node:assert/strict');
const { audit } = require('./audit-prod-v2.cjs');
test('reports missing V2 configuration without exposing values', () => {
  const issues = audit({ DATABASE_URL: 'postgresql://secret@legacy.example/db',
    PROD_V2_MIRROR_NOTICES_ENABLED: 'true' });
  assert.ok(issues.includes('DATABASE_URL'));
  assert.ok(issues.includes('WEB_SUB_V2_SECRET'));
  assert.ok(issues.includes('PROD_V2_MIRROR_NOTICES_ENABLED'));
  assert.ok(!JSON.stringify(issues).includes('secret@'));
});

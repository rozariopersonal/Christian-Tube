const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveProductionTarget } = require('./production-target.cjs');
const { selectProductionService } = require('./select-production-service.cjs');
const config = {
  apiBaseUrl: 'https://legacy.example',
  productionV2ApiBaseUrl: 'https://next.example',
  productionGeneration: 'v2',
};
test('resolves generations and explicit v2 override', () => {
  assert.deepEqual(resolveProductionTarget(config), {generation:'v2', apiBaseUrl:'https://next.example'});
  assert.equal(resolveProductionTarget(config, {PROD_V2_API_BASE_URL:'https://override.example'}).apiBaseUrl, 'https://override.example');
  assert.equal(resolveProductionTarget({...config, productionGeneration:'v1'}).apiBaseUrl, 'https://legacy.example');
});
test('rejects invalid or overlapping production origins', () => {
  for (const url of ['http://next.example', 'https://legacy.example', 'https://next.example/path', 'https://user@next.example', 'bad']) {
    assert.throws(() => resolveProductionTarget({...config, productionV2ApiBaseUrl:url}));
  }
  assert.throws(() => resolveProductionTarget({...config, productionGeneration:'v3'}));
  assert.throws(() => resolveProductionTarget({...config, productionV2ApiBaseUrl:undefined}));
});
test('never deploys v2 to the legacy service', () => {
  const env = {RENDER_PROD_SERVICE_ID:'old', RENDER_PROD_V2_SERVICE_ID:'new'};
  assert.equal(selectProductionService('v1', env), 'old');
  assert.equal(selectProductionService('v2', env), 'new');
  assert.throws(() => selectProductionService('v2', {...env, RENDER_PROD_V2_SERVICE_ID:'old'}));
  assert.throws(() => selectProductionService('v2', {}));
  assert.throws(() => selectProductionService('v1', {}));
  assert.throws(() => selectProductionService('v3', env));
});

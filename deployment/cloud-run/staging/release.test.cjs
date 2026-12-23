const test = require('node:test');
const assert = require('node:assert/strict');
const { names, release } = require('./release.cjs');

const sha = 'a'.repeat(40);
const digest = 'sha256:' + 'b'.repeat(64);

function fakeCloud(failPromotion = false) {
  const calls = [];
  const execute = (command, args) => {
    calls.push([command, ...args]);
    if (args[0] === 'artifacts') return digest;
    if (args[0] === 'run' && args[1] === 'services' && args[2] === 'describe') {
      const name = args[3];
      return JSON.stringify({ status: {
        url: 'https://' + name + '.example',
        traffic: [
          { percent: 100, revisionName: name + '-old' },
          { tag: 'r' + sha.slice(0, 12), revisionName: name + '-new', url: 'https://' + name + '-tag.example' },
        ],
      } });
    }
    if (failPromotion && args.includes('--to-revisions=ct-alpha-api-new=100')) throw new Error('promotion failed');
    return '';
  };
  return { calls, execute };
}

test('only permits staging channels and valid commits', async () => {
  assert.throws(() => names('prod'));
  await assert.rejects(release('alpha', 'main'), /Invalid source commit/);
});

test('migrates before staging, verifies before promotion, and removes tags', async () => {
  const cloud = fakeCloud();
  const verified = [];
  await release('alpha', sha, cloud.execute, async url => verified.push(url));
  const migrate = cloud.calls.findIndex(c => c.includes('execute'));
  const deploy = cloud.calls.findIndex(c => c.includes('--no-traffic'));
  assert.ok(migrate >= 0 && migrate < deploy);
  assert.deepEqual(verified, [
    'https://ct-alpha-api-tag.example', 'https://ct-alpha-api.example',
  ]);
  assert.equal(cloud.calls.filter(c => c.some(a => a.startsWith('--remove-tags='))).length, 2);
});

test('restores previous traffic when promotion fails', async () => {
  const cloud = fakeCloud(true);
  await assert.rejects(release('alpha', sha, cloud.execute, async () => {}), /promotion failed/);
  assert.ok(cloud.calls.some(c => c.includes('--to-revisions=ct-alpha-worker-old=100')));
  assert.ok(cloud.calls.some(c => c.includes('--to-revisions=ct-alpha-api-old=100')));
});

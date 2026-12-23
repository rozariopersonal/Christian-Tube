const test = require('node:test');
const assert = require('node:assert/strict');
const { activeRevision, release } = require('./release.cjs');

const sha = 'a'.repeat(40);
const origin = 'https://ct-prod-v2-api-duvmfihbna-uw.a.run.app';
const names = ['ct-prod-v2-worker', 'ct-prod-v2-api'];

function fakeCloud(fail) {
  const calls = [];
  const revisions = {};
  const run = (command, args) => {
    calls.push([command, ...args]);
    if (command === 'git') return sha;
    if (command === 'docker') return '';
    if (args[0] === 'artifacts') return 'sha256:' + 'b'.repeat(64);
    if (args[0] === 'run' && args[1] === 'services' && args[2] === 'describe') {
      const name = args[3];
      const traffic = [{ percent: 100, revisionName: name + '-old' }];
      if (revisions[name]) traffic.push(revisions[name]);
      return JSON.stringify({ metadata: { name }, status: { url: origin, traffic } });
    }
    if (args[0] === 'run' && args[1] === 'jobs' && args[2] === 'execute' && fail === 'migration') {
      throw new Error('migration failed');
    }
    if (args[0] === 'run' && args[1] === 'deploy') {
      const name = args[2];
      if (fail === 'stage' && name === names[1]) throw new Error('stage failed');
      const tag = args.find(arg => arg.startsWith('--tag=')).slice(6);
      revisions[name] = { tag, revisionName: name + '-new', url: 'https://tag.example' };
    }
    if (args[0] === 'run' && args[1] === 'services' && args[2] === 'update-traffic' &&
        fail === 'promote' && args[3] === names[1] && args[4].includes('-new=')) {
      throw new Error('promotion failed');
    }
    return '';
  };
  return { run, calls };
}

test('rejects split or missing traffic before changing anything', () => {
  assert.throws(() => activeRevision({ metadata: { name: 'api' }, status: { traffic: [] } }));
  assert.throws(() => activeRevision({ metadata: { name: 'api' }, status: { traffic: [
    { percent: 50, revisionName: 'a' }, { percent: 50, revisionName: 'b' },
  ] } }));
});

test('publishes the checked-out commit and promotes worker then API after a smoke test', async () => {
  const cloud = fakeCloud();
  const checks = [];
  const digest = await release({ ...cloud, env: { GITHUB_SHA: sha }, verify: async url => { checks.push(url); } });
  assert.equal(digest, 'sha256:' + 'b'.repeat(64));
  assert.deepEqual(checks, ['https://tag.example', origin]);
  const promotions = cloud.calls.filter(call => call.includes('--to-revisions=' + names[0] + '-new=100') ||
    call.includes('--to-revisions=' + names[1] + '-new=100'));
  assert.deepEqual(promotions.map(call => call[4]), names);
  assert.equal(cloud.calls.filter(call => call.some(arg => arg.startsWith('--remove-tags='))).length, 2);
});

test('never promotes a failed stage or smoke test', async () => {
  for (const stage of [true, false]) {
    const cloud = fakeCloud(stage ? 'stage' : undefined);
    await assert.rejects(release({ ...cloud, env: { GITHUB_SHA: sha }, verify: async () => { throw new Error('smoke failed'); } }));
    assert.equal(cloud.calls.some(call => call.some(arg => arg.startsWith('--to-revisions='))), false);
  }
});

test('restores both previous revisions when promotion or the live check fails', async () => {
  for (const failure of ['promote', 'live']) {
    const cloud = fakeCloud(failure);
    await assert.rejects(release({ ...cloud, env: { GITHUB_SHA: sha }, verify: async url => {
      if (failure === 'live' && url === origin) throw new Error('live check failed');
    } }));
    for (const name of names) {
      assert.equal(cloud.calls.some(call => call.includes('--to-revisions=' + name + '-old=100')), true);
    }
  }
});

test('rejects an unpinned checkout', async () => {
  const cloud = fakeCloud();
  await assert.rejects(release({ ...cloud, env: { GITHUB_SHA: 'c'.repeat(40) } }));
  assert.equal(cloud.calls.length, 1);
});

test('blocks service deployment when the migration job fails', async () => {
  const cloud = fakeCloud('migration');
  await assert.rejects(release({ ...cloud, env: { GITHUB_SHA: sha }, verify: async () => {} }));
  assert.equal(cloud.calls.some(call => call[0] === 'gcloud' && call[1] === 'run' && call[2] === 'deploy'), false);
});

test('runs the migration job before staging either service', async () => {
  const cloud = fakeCloud();
  await release({ ...cloud, env: { GITHUB_SHA: sha }, verify: async () => {} });
  const migration = cloud.calls.findIndex(call => call[1] === 'run' && call[2] === 'jobs' && call[3] === 'execute');
  const staging = cloud.calls.findIndex(call => call[1] === 'run' && call[2] === 'deploy');
  assert.ok(migration >= 0 && staging > migration);
});

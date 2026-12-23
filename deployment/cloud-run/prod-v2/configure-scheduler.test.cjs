const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function runScheduler({ failUpdate = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-scheduler-test-'));
  try {
    const fake = path.join(dir, 'gcloud.ps1');
    const log = path.join(dir, 'calls.jsonl');
    fs.writeFileSync(fake, `
$line = ConvertTo-Json -InputObject @($args) -Compress
Add-Content -LiteralPath $env:CT_SCHEDULER_TEST_LOG -Value $line
if ($args[2] -eq 'list') {
  Write-Output '[{"name":"projects/p/locations/us-west1/jobs/ct-prod-v2-poll"},{"name":"projects/p/locations/us-west1/jobs/ct-prod-v2-video-push"},{"name":"projects/p/locations/us-west1/jobs/ct-prod-v2-embedding"},{"name":"projects/p/locations/us-west1/jobs/unrelated"}]'
}
if ($env:CT_SCHEDULER_TEST_FAIL -eq 'true' -and $args[2] -eq 'update') { exit 1 }
exit 0
`);
    const result = spawnSync('pwsh', [
      '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'configure-scheduler.ps1'),
      '-Project', 'test-project', '-WorkerUrl', 'https://worker-abc.a.run.app', '-Gcloud', fake,
    ], {
      encoding: 'utf8',
      env: { ...process.env, CT_SCHEDULER_TEST_LOG: log, CT_SCHEDULER_TEST_FAIL: String(failUpdate) },
    });
    if (result.error) throw result.error;
    const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split(/\r?\n/).map(JSON.parse) : [];
    return { status: result.status, stderr: result.stderr, calls };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('updates weekly analytics, creates missing jobs, and retires only the named jobs', () => {
  const { status, stderr, calls } = runScheduler();
  assert.equal(status, 0, stderr);
  assert.deepEqual(calls.filter(c => c[2] === 'delete').map(c => c[3]), [
    'ct-prod-v2-video-push', 'ct-prod-v2-embedding',
  ]);
  const analytics = calls.find(c => c.includes('ct-prod-v2-analytics'));
  assert.equal(analytics[2], 'create');
  assert.ok(analytics.includes('--schedule=0 0 * * 1'));
  assert.ok(analytics.includes('--time-zone=UTC'));
  const poll = calls.find(c => c.includes('ct-prod-v2-poll'));
  assert.equal(poll[2], 'update');
  assert.ok(poll.includes('--schedule=*/5 * * * *'));
  assert.ok(calls.every(c => !c.includes('unrelated')));
});

test('keeps the old jobs if configuring the replacement fails', () => {
  const { status, calls } = runScheduler({ failUpdate: true });
  assert.notEqual(status, 0);
  assert.ok(!calls.some(c => c[2] === 'delete'));
});

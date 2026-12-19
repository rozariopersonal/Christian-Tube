import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWebRun } from './validate-web-run.mjs';

const run = {
  status: 'completed', conclusion: 'success', event: 'push',
  path: '.github/workflows/release-alpha.yml',
  head_branch: 'develop', head_sha: 'a'.repeat(40),
};

test('maps release branches to projects', () => {
  assert.equal(validateWebRun(run, 'alpha'), run.head_sha);
  for (const target of ['beta', 'prod']) {
    assert.equal(validateWebRun({ ...run, head_branch: 'main' }, target), run.head_sha);
    assert.equal(validateWebRun({ ...run, head_branch: 'hotfix/1.0.0' }, target), run.head_sha);
    assert.throws(() => validateWebRun(run, target));
  }
});

test('rejects invalid runs and targets', () => {
  for (const change of [
    { status: 'in_progress' }, { conclusion: 'failure' }, { event: 'workflow_dispatch' },
    { path: '.github/workflows/other.yml' }, { head_sha: 'bad' },
  ]) assert.throws(() => validateWebRun({ ...run, ...change }, 'alpha'));
  assert.throws(() => validateWebRun(run, 'unknown'));
  assert.equal(validateWebRun({ ...run, path: '.github/workflows/web-build.yml', head_branch: 'main' }, 'beta'), run.head_sha);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseScope } from './release-change-scope.mjs';

test('skips only known test and workflow changes', () => {
  assert.equal(releaseScope([
    '.maestro/smoke_flow.yaml',
    '.github/workflows/pr_validation.yml',
    '.github/workflows/release.yml',
    'scripts/release-change-scope.mjs',
    'scripts/release-change-scope.test.mjs',
  ]), 'test-only');
});

test('requires a release for application, configuration, or unknown changes', () => {
  for (const path of ['apps/backend/src/main.ts', 'apps/mobile/lib/main.dart',
    'render.yaml', 'scripts/release-version.mjs', 'other/file']) {
    assert.equal(releaseScope(['.maestro/smoke_flow.yaml', path]), 'release');
  }
  assert.equal(releaseScope([]), 'release');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { compareVersions, parseVersion } from './whats-new-versions.mjs';
import { buildWhatsNewHistory, highlightFromCommit } from './build-whats-new-history.mjs';

const require = createRequire(import.meta.url);
const { requiredUpdateMarker } = require('./mobile-update-policy.cjs');
const { formatReleaseHighlights } = require('./release-highlight-notes.cjs');

test('compares release and prerelease tags numerically', () => {
  assert.equal(compareVersions('v2.10.0+1', '2.9.9'), 1);
  assert.equal(compareVersions('2.4.9-alpha-10', '2.4.9-alpha-2'), 1);
  assert.equal(compareVersions('2.4.9', '2.4.9-beta.1'), 1);
  assert.equal(compareVersions('2.4.9-alpha.1', '2.4.9-beta.1'), -1);
  assert.equal(compareVersions('bad', '2.4.9'), null);
  assert.equal(parseVersion('2.4.9-beta..1'), null);
});

test('builds separate version ranges and prefers curated highlights', () => {
  const git = (args) => {
    if (args[0] === 'tag') return 'v2.4.8\nv2.4.9-beta.1\nv2.4.7\nv3.0.0';
    if (args[0] === 'merge-base') return 'ancestor';
    if (args[0] === 'log' && args.at(-1) === 'refs/tags/v2.4.8..HEAD') {
      return '3819e5eb00000000000000000000000000000000\tperf(sync): defer progress and preference cloud writes\n' +
        'abcd\tfeat(reader): add reading controls\n' +
        'efgh\tfix(ci): update workflow';
    }
    if (args[0] === 'log') return 'abcd\tfix(reader): correct chapter navigation';
    throw new Error('Unexpected git command');
  };
  const history = buildWhatsNewHistory('2.4.9', 'prod', git);
  assert.deepEqual(history.releases.map((r) => r.version), ['2.4.9', '2.4.8']);
  assert.deepEqual(history.releases[0].items.map((i) => i.id), ['local-progress', 'add-reading-controls']);
  assert.equal(history.releases[0].showOnUpdate, true);
  assert.throws(() => buildWhatsNewHistory('invalid', 'prod', git));
  assert.equal(highlightFromCommit('perf(db): batch API requests'), null);
  assert.equal(highlightFromCommit('fix(deploy): honor staging backend suspension'), null);
  assert.equal(highlightFromCommit('fix: restart backend workers'), null);
  assert.equal(highlightFromCommit('feat(reader): add reading controls').title, 'Add reading controls');
  assert.equal(highlightFromCommit('chore: update tooling'), null);
});

test('formats the matching version without repeating old release notes', () => {
  const history = {
    currentVersion: '2.4.9',
    releases: [{ version: '2.4.9', items: [
      { badge: 'new', title: 'Reader controls', summary: 'Choose your reading view.' },
      { badge: 'fix', title: 'Audio lookup', summary: '' },
    ] }],
  };
  assert.match(formatReleaseHighlights(history, 'v2.4.9'), /Reader controls/);
  assert.match(formatReleaseHighlights(history, 'v2.4.9'), /Resolved/);
  assert.equal(formatReleaseHighlights(history, 'v2.4.8'), null);
  assert.match(formatReleaseHighlights({
    currentVersion: '2.4.9', releases: [{ version: '2.4.9', items: [] }],
  }, 'v2.4.9'), /maintenance/);
});

test('only publishes valid minimum versions that the release can satisfy', () => {
  assert.equal(requiredUpdateMarker('prod', 'v2.4.9', { prod: null }), '');
  assert.equal(requiredUpdateMarker('prod', 'v2.5.0', { prod: '2.4.9' }),
    '<!-- christianapp-minimum-supported: 2.4.9 -->');
  assert.throws(() => requiredUpdateMarker('prod', 'v2.4.9', { prod: '2.5.0' }));
  assert.throws(() => requiredUpdateMarker('prod', 'v2.4.9', { prod: 'invalid' }));
  assert.throws(() => requiredUpdateMarker('unknown', 'v2.4.9', { prod: null }));
});

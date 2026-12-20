const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { findAudioCandidates, readAudioRelease } = require('./audio_publish_candidate.cjs');

const now = Date.parse('2026-12-17T12:00:00Z');
const track = (id, changes = {}) => ({
  id, seriesId: 'series', audioUrl: 'https://audio.example/' + id + '.mp3',
  title: id, language: 'Tamil', ...changes,
});
const old = track('old');
const fresh = track('fresh');
const sourceEvidence = async ({ id, audioUrl }) => ({ sourceId: id, audioUrl, publishedAt: now });
const select = (overrides = {}) => findAudioCandidates({
  before: [old], after: [old, fresh], now, sourceEvidence, checkPlayable: async () => true, ...overrides,
});

test('takes exact series, track and language from a verified new release entry', async () => {
  assert.deepEqual(await select(), [{
    sourceId: 'fresh', publishedAt: now, trackId: 'fresh', seriesId: 'series',
    title: 'fresh', language: 'Tamil',
  }]);
});

test('baseline, rename, URL protocol/query repair, and bulk import stay silent without evidence or media calls', async () => {
  const fail = () => assert.fail('unexpected probe');
  for (const update of [
    { before: [] },
    { after: [{ ...old, title: 'Renamed' }] },
    { before: [{ ...old, audioUrl: 'http://www.audio.example/old.mp3' }],
      after: [track('renamed', { audioUrl: old.audioUrl + '?download=1' })] },
    { after: Array.from({ length: 11 }, (_, i) => track('added_' + i)) },
    { after: [track('unsafe', { audioUrl: 'file:///private.mp3' })] },
  ]) {
    assert.deepEqual(await select({ ...update, sourceEvidence: fail, checkPlayable: fail }), []);
  }
});

test('missing, old, future, replayed, mismatched, or unplayable audio stays silent', async () => {
  const evidence = await sourceEvidence(fresh);
  for (const value of [null, { ...evidence, publishedAt: now - 3 * 86400000 },
    { ...evidence, publishedAt: now + 1 }, { ...evidence, previouslyKnown: true },
    { ...evidence, audioUrl: old.audioUrl }]) {
    assert.deepEqual(await select({ sourceEvidence: async () => value,
      checkPlayable: () => assert.fail('unexpected media probe') }), []);
  }
  assert.deepEqual(await select({ checkPlayable: async () => false }), []);
});

test('reads committed catalog and tracklist instead of dirty workspace; verifies exact track destination', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'audio-candidate-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf-8' }).trim();
  git('init', '-q');
  mkdirSync(join(repo, 'audio/series'), { recursive: true });
  writeFileSync(join(repo, 'audio/catalog.json'), JSON.stringify([{ id: 'series' }]));
  function commit(tracks) {
    writeFileSync(join(repo, 'audio/series/series.json'), JSON.stringify({ id: 'series', language: 'Tamil', tracks }));
    git('add', 'audio');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.net', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  }
  const before = commit([old]);
  const after = commit([old, fresh]);
  writeFileSync(join(repo, 'audio/catalog.json'), 'dirty working tree');
  assert.equal((await select({ before: readAudioRelease(repo, before), after: readAudioRelease(repo, after) }))[0].trackId, 'fresh');
  assert.throws(() => readAudioRelease(repo, 'HEAD'), /full release SHA/);
});

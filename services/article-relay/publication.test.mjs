import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('new fresh payload qualifies; index-only, audio-only, edits and backfills do not', () => {
  const directory = mkdtempSync(tmpdir() + '/article-candidate-test-');
  const command = (args) => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim();
  const write = (path, data) => writeFileSync(directory + '/' + path, JSON.stringify(data));
  const commit = () => {
    command(['add', '.']);
    command(['-c', 'user.name=fixture', '-c', 'user.email=fixture@invalid', 'commit', '-qm', 'fixture']);
    return command(['rev-parse', 'HEAD']);
  };
  const candidate = fileURLToPath(new URL('../../tool/article_publish_candidate.cjs', import.meta.url));
  const check = (before, after) => execFileSync(process.execPath, [candidate, directory, before, after], { encoding: 'utf8' }).trim();

  try {
    command(['init', '-q']);
    mkdirSync(directory + '/articles/ta', { recursive: true });
    mkdirSync(directory + '/audio');
    write('articles/articles_index.json', []);
    const baseline = commit();
    write('audio/catalog.json', { version: 1 });
    write('articles/articles_index.json', [{ title: 'Index only' }]);
    const noPayload = commit();
    assert.equal(check(baseline, noPayload), '');
    write('articles/ta/2001_01_01.json', { id: '2001_01_01', date: '2001-01-01', title: 'Backfill', lines: ['Text'] });
    const historic = commit();
    assert.equal(check(noPayload, historic), '');

    const date = new Date().toISOString().slice(0, 10);
    const id = date.replaceAll('-', '_');
    write('articles/ta/' + id + '.json', { id, date, title: 'Current', lines: ['Text'] });
    const current = commit();
    assert.equal(check(historic, current), current);
    write('articles/ta/' + id + '.json', { id, date, title: 'Corrected', lines: ['Text'] });
    const edit = commit();
    assert.equal(check(current, edit), '');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

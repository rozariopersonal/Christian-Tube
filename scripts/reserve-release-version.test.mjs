import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('./reserve-release-version.mjs', import.meta.url));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

test('concurrent Alpha and Beta releases reserve different tags for the same commit', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-reservation-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source.git');
  const published = path.join(dir, 'published.git');
  const seed = path.join(dir, 'seed');
  git(dir, 'init', '--bare', source);
  git(dir, 'init', '--bare', published);
  git(dir, 'init', seed);
  git(seed, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-m', 'Initial');
  const sha = git(seed, 'rev-parse', 'HEAD');
  git(seed, 'push', source, 'HEAD:refs/heads/develop');
  git(seed, 'push', published, 'HEAD:refs/tags/v2.4.0-alpha-45');
  const clones = ['one', 'two'].map((name) => path.join(dir, name));
  for (const clone of clones) git(dir, 'clone', '--branch', 'develop', source, clone);
  const reserve = (channel) => Promise.all(clones.map(async (cwd, index) => {
    const { stdout } = await exec(process.execPath, [script, channel, '2.4.0'], {
      cwd,
      env: { ...process.env, RELEASE_TAGS_REMOTE: published, RELEASE_SOURCE_SHA: sha, RELEASE_RESERVATION_ID: `${channel}-${index}` },
    });
    return stdout.trim();
  }));
  for (const [channel, expected] of [
    ['alpha', ['2.4.0-alpha-46', '2.4.0-alpha-47']],
    ['beta', ['2.4.0-beta.1', '2.4.0-beta.2']],
  ]) {
    const versions = await reserve(channel);
    assert.deepEqual(versions.sort(), expected);
    for (const version of versions) {
      assert.equal(git(source, 'rev-parse', `v${version}^{commit}`), sha);
    }
    assert.notEqual(git(source, 'rev-parse', `v${versions[0]}`), git(source, 'rev-parse', `v${versions[1]}`));
  }
});

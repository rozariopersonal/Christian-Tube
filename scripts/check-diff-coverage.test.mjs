import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const gate = fileURLToPath(new URL('./check-diff-coverage.mjs', import.meta.url));

test('coverage joins the shards without double-counting executable lines', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'flutter-coverage-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
    git('init', '-q');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
      'commit', '-q', '--allow-empty', '-m', 'base');
    const base = git('rev-parse', 'HEAD').trim();
    writeFileSync(join(cwd, 'fixture.dart'), 'void first() {}\nvoid second() {}\n');
    git('add', 'fixture.dart');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
      'commit', '-q', '-m', 'fixture');
    writeFileSync(join(cwd, 'a.info'), 'SF:fixture.dart\nDA:1,1\nDA:2,0\nend_of_record\n');
    writeFileSync(join(cwd, 'b.info'), 'SF:fixture.dart\nDA:1,0\nDA:2,1\nend_of_record\n');
    const check = (...files) => spawnSync(process.execPath,
      [gate, '--base', base, '--min', '80', ...files.flatMap(file => ['--lcov', file])],
      { cwd, encoding: 'utf8' });

    const single = check('a.info');
    assert.equal(single.status, 1);
    assert.match(single.stdout + single.stderr, /1\/2 \(50\.0%\)/);
    for (const files of [['a.info', 'b.info'], ['b.info', 'a.info']]) {
      const both = check(...files);
      assert.equal(both.status, 0, both.stderr);
      assert.match(both.stdout, /2\/2 \(100\.0%\)/);
    }
    const missing = check('a.info', 'missing.info');
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /LCOV file not found/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

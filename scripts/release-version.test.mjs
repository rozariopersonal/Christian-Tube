import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('./release-version.mjs', import.meta.url));
const run = (op, arg, tags, from = '') => spawnSync(process.execPath, [path, op, arg, from], {
  input: tags.map((t) => 'a'.repeat(40) + '\trefs/tags/' + t).join('\n'),
  encoding: 'utf8'
});
const scenarios = [
  ['continue Alpha without a core bump', 'alpha', '2.3.16', ['v2.4.0-alpha.1'], '', '2.4.0-alpha-2'],
  ['new Beta base resets Alpha to one', 'alpha', '2.4.0', ['v2.4.0-alpha-19','v2.5.0-beta.1'], '', '2.5.0-alpha-1'],
  ['hotfix never rolls Alpha backward', 'alpha', '2.4.0', ['v2.4.1','v2.5.0-alpha-2'], '', '2.5.0-alpha-3'],
  ['legacy zero still advances', 'alpha', '2.4.0', ['v2.4.0-alpha-0'], '', '2.4.0-alpha-1'],
  ['first Beta uses selected base', 'beta', '2.5.0', ['v2.4.0'], '', '2.5.0-beta.1'],
  ['the same Beta line only advances its counter', 'beta', '2.5.0', ['v2.4.0','v2.5.0-beta.9'], '', '2.5.0-beta.10'],
  ['hotfix gets its own Beta line', 'beta', '2.4.1', ['v2.4.0','v2.5.0-beta.1'], '2.4.0', '2.4.1-beta.1'],
  ['hotfix does not replace newer rolling Beta', 'beta-roll', 'v2.4.1-beta.1', ['v2.4.1-beta.1','v2.5.0-beta.1'], '', 'no'],
  ['current normal Beta may update rolling Beta', 'beta-roll', 'v2.5.0-beta.2', ['v2.5.0-beta.2'], '', 'yes'],
  ['promotion preserves the exact Beta base', 'production', 'v2.4.1-beta.2', ['v2.4.0','v2.4.1-beta.2','v2.5.0-beta.1'], '', 'v2.4.1'],
  ['new cycle required after production', 'beta', '2.4.0', ['v2.4.0'], '', null],
  ['reject non-patch hotfix', 'beta', '2.5.0', ['v2.4.0'], '2.4.0', null],
  ['reject stale Beta candidate', 'production', 'v2.4.1-beta.1', ['v2.4.1-beta.1','v2.4.1-beta.2'], '', null],
  ['reject production rollback', 'production', 'v2.4.1-beta.2', ['v2.4.2','v2.4.1-beta.2'], '', null],
  ['reject normal Beta rollback', 'beta', '2.4.1', ['v2.5.0-beta.1'], '', null]
];
for (const [label, op, value, tags, from, expected] of scenarios) {
  test(label, () => {
    const p = run(op, value, tags, from);
    if (expected === null) assert.notEqual(p.status, 0);
    else {
      assert.equal(p.status, 0, p.stderr);
      assert.equal(p.stdout.trim(), expected);
    }
  });
}

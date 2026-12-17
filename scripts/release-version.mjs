import { readFileSync } from 'node:fs';

function parse(s) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta)[.-](\d+))?$/i.exec(s);
  return m && { core: m.slice(1, 4).map(Number), channel: m[4]?.toLowerCase(), counter: Number(m[5] || 0) };
}
const cmp = (a, b) => a.reduce((r, n, i) => r || n - b[i], 0);
const compare = (a, b) => cmp(a.core, b.core) || a.counter - b.counter;
const max = (list) => list.reduce((highest, item) => !highest || compare(item, highest) > 0 ? item : highest, null);
const core = (v) => v.core.join('.');
function base(s) {
  const v = parse(s);
  if (!v || v.channel || core(v) !== s) throw new Error('Expected a plain version base: ' + s);
  return v;
}

const [op, arg, hotfixBase] = process.argv.slice(2);
const tags = readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
  const m = /^[a-f0-9]{40,64}\s+refs\/tags\/(\S+)$/i.exec(line);
  if (!m) throw new Error('Cannot parse release tag listing');
  return parse(m[1]);
}).filter(Boolean);
const stable = max(tags.filter((t) => !t.channel));
const betas = tags.filter((t) => t.channel === 'beta');
const alphas = tags.filter((t) => t.channel === 'alpha');
const beta = max(betas);
const same = (list, v) => max(list.filter((t) => cmp(t.core, v.core) === 0));
if (op === 'alpha') {
  const v = max([base(arg), stable, beta, ...alphas].filter(Boolean));
  console.log(core(v) + '-alpha-' + ((same(alphas, v)?.counter ?? 0) + 1));
} else if (op === 'beta') {
  const v = arg ? base(arg) : beta;
  if (!v || (stable && cmp(v.core, stable.core) <= 0)) throw new Error('Choose a new Beta base in releases/beta-base.txt; the previous line is already stable');
  if (hotfixBase) {
    const from = base(hotfixBase);
    if (cmp(v.core, [from.core[0], from.core[1], from.core[2] + 1]) !== 0) throw new Error('Hotfix must bump only the production patch');
  } else if (beta && cmp(v.core, beta.core) < 0) throw new Error('Main cannot reopen an older Beta line');
  console.log(core(v) + '-beta.' + ((same(betas, v)?.counter ?? 0) + 1));
} else if (op === 'beta-roll') {
  const v = parse(arg);
  if (v?.channel !== 'beta') throw new Error('Expected a Beta tag');
  console.log(!beta || compare(v, beta) >= 0 ? 'yes' : 'no');
} else if (op === 'production') {
  const v = parse(arg);
  if (v?.channel !== 'beta') throw new Error('Expected a tested Beta tag');
  if (stable && cmp(v.core, stable.core) <= 0) throw new Error('Refusing to ship at or behind an existing production release');
  if (same(betas, v)?.counter !== v.counter) throw new Error('Only the latest published Beta of this release line can be approved');
  console.log('v' + core(v));
} else throw new Error('Unknown release operation');

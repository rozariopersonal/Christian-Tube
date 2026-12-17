import { readFileSync } from 'node:fs';

const alpha = /^v?(\d+)\.(\d+)\.(\d+)-alpha[.-](\d+)$/i;
const parse = (tag) => alpha.exec(tag)?.slice(1).map(Number);
const compare = (a, b) => a.reduce((order, n, i) => order || n - b[i], 0);

export function chooseAlpha(command, value, pages) {
  if (!Array.isArray(pages) || !pages.length || !pages.every(Array.isArray)) {
    throw new Error('Expected the release API to return paginated results');
  }
  const highest = pages.flat()
    .filter((release) => !release.draft)
    .map((release) => parse(release.tag_name))
    .filter(Boolean)
    .reduce((best, version) => !best || compare(version, best) > 0 ? version : best, null);

  if (command === 'next') {
    const base = parse(value + '-alpha-0');
    if (!base) throw new Error('Invalid Alpha base: ' + value);
    if (!highest || compare(base.slice(0, 3), highest) > 0) return value + '-alpha-0';
    return highest.slice(0, 3).join('.') + '-alpha-' + (highest[3] + 1);
  }
  if (command !== 'new' && command !== 'roll') throw new Error('Unknown Alpha check: ' + command);
  const candidate = parse(value);
  if (!candidate) throw new Error('Invalid Alpha version: ' + value);
  if (highest && compare(candidate, highest) < (command === 'new' ? 1 : 0)) {
    throw new Error('Refusing to publish ' + value + '; the release repository already contains ' +
      highest.slice(0, 3).join('.') + '-alpha-' + highest[3]);
  }
}

const [command, value] = process.argv.slice(2);
const result = chooseAlpha(command, value, JSON.parse(readFileSync(0, 'utf8')));
if (result) console.log(result);

interface Version {
  core: number[];
  pre: string[];
}

function parse(raw: string | null): Version | null {
  if (!raw) return null;
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([a-z0-9.-]+))?(?:\+[a-z0-9.-]+)?$/i.exec(raw.trim());
  if (!match) return null;
  const core = match.slice(1, 4).map(Number);
  const pre = match[4]?.toLowerCase().split(/[.-]/) ?? [];
  return core.every(Number.isSafeInteger) && pre.every(Boolean) ? { core, pre } : null;
}

export function compareWhatsNewVersions(a: string | null, b: string | null): number | null {
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) {
    if (left.core[i] !== right.core[i]) return left.core[i] < right.core[i] ? -1 : 1;
  }
  if (!left.pre.length || !right.pre.length) {
    return left.pre.length === right.pre.length ? 0 : left.pre.length ? -1 : 1;
  }
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i++) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) {
      if (BigInt(x) === BigInt(y)) continue;
      return BigInt(x) < BigInt(y) ? -1 : 1;
    }
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

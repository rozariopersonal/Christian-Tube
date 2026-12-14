import fs from 'node:fs';
import path from 'node:path';

const PRIORITY = { new: 0, critical_fix: 1, fix: 2, improved: 3 };
const rawVersion = process.argv[2];
if (!rawVersion) {
  console.error('Usage: node scripts/aggregate-whats-new.mjs <version>');
  process.exit(1);
}
const version = rawVersion.trim().replace(/^v/i, '');

const unreleasedDir = path.resolve('releases/unreleased');
const whatsNewPath = path.resolve('releases/whats_new.json');

const files = fs.existsSync(unreleasedDir)
  ? fs.readdirSync(unreleasedDir).filter((f) => f.endsWith('.json'))
  : [];

const items = files
  .map((f) => JSON.parse(fs.readFileSync(path.join(unreleasedDir, f), 'utf8')))
  .sort((a, b) => (PRIORITY[a.badge] ?? 9) - (PRIORITY[b.badge] ?? 9));

const existing = fs.existsSync(whatsNewPath)
  ? JSON.parse(fs.readFileSync(whatsNewPath, 'utf8'))
  : { releases: [] };

const releases = [
  { version, showOnUpdate: items.length > 0, items },
  ...(existing.releases || []).filter((r) => r.version !== version),
];

fs.writeFileSync(whatsNewPath, JSON.stringify({ releases }, null, 2) + '\n');

for (const f of files) {
  fs.unlinkSync(path.join(unreleasedDir, f));
}

const manifestPath = path.resolve('releases/manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.revision = `${version}-${Date.now()}`;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

console.log(`Aggregated ${items.length} item(s) for v${version} into releases/whats_new.json.`);

#!/usr/bin/env node
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const VALID_BADGES = new Set(['new', 'critical_fix', 'fix', 'improved']);
const PRIORITY = { new: 0, critical_fix: 1, fix: 2, improved: 3 };
const JARGON_WORDS = [
  'bug',
  'crash',
  'exception',
  'null',
  'api',
  'endpoint',
  'cache',
  'sync',
  'refactor',
  'widget',
  'pr',
  'migration',
  'state',
  'overflow',
];

function run(cmd, options = {}) {
  const out = execSync(cmd, {
    encoding: 'utf8',
    stdio: options.stdio ?? ['ignore', 'pipe', 'pipe'],
    ...options,
  });
  return (out ?? '').toString().trim();
}

function tryRun(cmd) {
  try {
    return { ok: true, output: run(cmd) };
  } catch (err) {
    return {
      ok: false,
      output: (err.stdout || err.stderr || err.message || '').toString().trim(),
    };
  }
}

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

function preflight() {
  console.log('=== Release Preflight: develop -> main ===\n');

  const status = run('git status --porcelain');
  const releasesStatus = fs.existsSync('releases/.git')
    ? tryRun('git -C releases status --porcelain')
    : { ok: false, output: '' };

  if (status) {
    console.log('Working tree changes:\n' + status + '\n');
  } else {
    console.log('Working tree: clean');
  }

  if (!fs.existsSync('releases/.git')) {
    console.log('Submodule releases/: not initialized (run git submodule update --init releases)');
  } else if (releasesStatus.ok && releasesStatus.output) {
    console.log('Submodule releases/ changes:\n' + releasesStatus.output + '\n');
  } else {
    console.log('Submodule releases/: clean');
  }

  console.log('Fetching origin/main and origin/develop...');
  run('git fetch origin main develop --tags', { stdio: 'inherit' });

  const oldDevelopSha = run('git rev-parse origin/develop');
  const mainSha = run('git rev-parse origin/main');
  const ahead = Number(run('git rev-list --count origin/main..origin/develop'));
  const behind = Number(run('git rev-list --count origin/develop..origin/main'));

  console.log(`origin/main:    ${mainSha}`);
  console.log(`origin/develop: ${oldDevelopSha}`);
  console.log(`Divergence:     develop is ${ahead} commit(s) ahead, ${behind} commit(s) behind main`);

  if (ahead === 0) {
    console.log('\nNothing to release: origin/develop has no commits ahead of origin/main.');
  }
  if (behind > 0) {
    console.warn(`\nWARNING: origin/develop is ${behind} commit(s) behind origin/main. Merge main into develop first.`);
  }

  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const pubspec = fs.readFileSync('apps/mobile/pubspec.yaml', 'utf8');
  const pubspecVersion = pubspec.match(/^version:\s*(.+)$/m)?.[1]?.trim() || 'unknown';
  const latestTag = tryRun('git describe --tags --abbrev=0 origin/develop').output || 'none';

  console.log(`\nVersions:`);
  console.log(`  package.json:            ${pkg.version}`);
  console.log(`  apps/mobile/pubspec.yaml: ${pubspecVersion}`);
  console.log(`  Latest tag (develop):    ${latestTag}`);

  const changedFilesRaw = tryRun('git diff --name-only origin/main..origin/develop').output;
  const changedFiles = changedFilesRaw ? changedFilesRaw.split(/\r?\n/).filter(Boolean) : [];
  const surfaces = {
    mobile: changedFiles.filter((f) => f.startsWith('apps/mobile/')).length,
    backend: changedFiles.filter((f) => f.startsWith('apps/backend/')).length,
    web: changedFiles.filter((f) => f.startsWith('apps/web/')).length,
    tools: changedFiles.filter((f) => f.startsWith('tools/') || f.startsWith('services/')).length,
    migrations: changedFiles.filter((f) => f.includes('prisma/migrations') || f.endsWith('.sql')).length,
    releases: changedFiles.filter((f) => f === 'releases' || f.startsWith('releases/')).length,
  };
  console.log('\nChanged surfaces (origin/main..origin/develop):');
  for (const [k, v] of Object.entries(surfaces)) {
    console.log(`  ${k}: ${v} file(s)`);
  }

  const unreleasedDir = path.resolve('releases/unreleased');
  const unreleased = fs.existsSync(unreleasedDir)
    ? fs.readdirSync(unreleasedDir).filter((f) => f.endsWith('.json'))
    : [];
  console.log(`\nUnreleased What's New files: ${unreleased.length}`);
  for (const f of unreleased) {
    console.log(`  - releases/unreleased/${f}`);
  }

  const openPrs = tryRun('gh pr list --base develop --state open --json number,title,headRefName');
  if (openPrs.ok) {
    const prs = JSON.parse(openPrs.output || '[]');
    console.log(`\nOpen PRs targeting develop: ${prs.length}`);
    for (const pr of prs) {
      console.log(`  #${pr.number} [${pr.headRefName}] ${pr.title}`);
    }
    if (prs.length > 0) {
      console.warn('WARNING: Freeze/merge or rebase open PRs before resetting develop to main.');
    }
  } else {
    console.log('\nOpen PRs targeting develop: (gh CLI unavailable or unauthenticated)');
  }

  console.log(`\nSaved OLD_DEVELOP_SHA=${oldDevelopSha}`);
}

function validateItems(items, { strict = false } = {}) {
  if (!Array.isArray(items)) {
    fail('Expected an array of What\'s New items (or { items: [...] }).');
  }
  const errors = [];
  const warnings = [];
  const seenIds = new Set();

  for (const [idx, item] of items.entries()) {
    const label = item?.id || `item[${idx}]`;
    for (const field of ['id', 'badge', 'title', 'summary', 'detail']) {
      if (typeof item?.[field] !== 'string' || !item[field].trim()) {
        errors.push(`${label}: missing or empty "${field}"`);
      }
    }
    if (typeof item?.important !== 'boolean') {
      errors.push(`${label}: "important" must be a boolean`);
    }
    if (!VALID_BADGES.has(item?.badge)) {
      errors.push(`${label}: invalid badge "${item?.badge}"`);
    }
    if (item?.id) {
      if (seenIds.has(item.id)) {
        errors.push(`${label}: duplicate id`);
      }
      seenIds.add(item.id);
    }
    if (item?.action !== undefined) {
      if (
        typeof item.action !== 'object' ||
        typeof item.action.label !== 'string' ||
        !item.action.label.trim() ||
        typeof item.action.route !== 'string' ||
        !item.action.route.trim()
      ) {
        errors.push(`${label}: invalid "action" object (requires non-empty label and route)`);
      }
    }

    const text = `${item?.title || ''} ${item?.summary || ''} ${item?.detail || ''}`.toLowerCase();
    for (const word of JARGON_WORDS) {
      const re = new RegExp(`\\b${word}\\b`, 'i');
      if (re.test(text)) {
        warnings.push(`${label}: contains technical jargon "${word}"`);
      }
    }
  }

  for (const w of warnings) {
    console.warn(`WARN: ${w}`);
  }
  if (errors.length > 0 || (strict && warnings.length > 0)) {
    for (const e of errors) {
      console.error(`ERROR: ${e}`);
    }
    process.exit(1);
  }
  console.log(`Validated ${items.length} What's New item(s) (${warnings.length} warning(s)).`);
}

function loadItemsFile(filePath) {
  const raw = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  return Array.isArray(raw) ? raw : raw.items;
}

function applyWhatsNew(rawVersion, itemsFilePath) {
  if (!rawVersion || !itemsFilePath) {
    fail('Usage: apply-whats-new <version> <items-json-path>');
  }
  const version = rawVersion.trim().replace(/^v/i, '');
  const items = loadItemsFile(itemsFilePath);
  validateItems(items);

  const sorted = [...items].sort(
    (a, b) => (PRIORITY[a.badge] ?? 9) - (PRIORITY[b.badge] ?? 9)
  );

  const whatsNewPath = path.resolve('releases/whats_new.json');
  const existing = fs.existsSync(whatsNewPath)
    ? JSON.parse(fs.readFileSync(whatsNewPath, 'utf8'))
    : { releases: [] };

  const releases = [
    { version, showOnUpdate: sorted.length > 0, items: sorted },
    ...(existing.releases || []).filter((r) => r.version !== version),
  ];

  fs.writeFileSync(whatsNewPath, JSON.stringify({ releases }, null, 2) + '\n');

  const unreleasedDir = path.resolve('releases/unreleased');
  if (fs.existsSync(unreleasedDir)) {
    for (const f of fs.readdirSync(unreleasedDir).filter((n) => n.endsWith('.json'))) {
      fs.unlinkSync(path.join(unreleasedDir, f));
    }
  }

  const manifestPath = path.resolve('releases/manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.revision = `${version}-${Date.now()}`;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }

  // Generate RELEASE_NOTES.md so scripts/generate-release-notes.js uses curated notes
  const groups = {
    new: sorted.filter((i) => i.badge === 'new'),
    fixes: sorted.filter((i) => i.badge === 'critical_fix' || i.badge === 'fix'),
    improved: sorted.filter((i) => i.badge === 'improved'),
  };
  let md = '';
  if (groups.new.length) {
    md += '#### ✨ New\n' + groups.new.map((i) => `- **${i.title}** — ${i.summary}`).join('\n') + '\n\n';
  }
  if (groups.fixes.length) {
    md += '#### 🐛 Resolved\n' + groups.fixes.map((i) => `- **${i.title}** — ${i.summary}`).join('\n') + '\n\n';
  }
  if (groups.improved.length) {
    md += '#### ⚡ Improved\n' + groups.improved.map((i) => `- **${i.title}** — ${i.summary}`).join('\n') + '\n\n';
  }
  fs.writeFileSync(path.resolve('RELEASE_NOTES.md'), md.trim() + '\n');

  console.log(`Applied ${sorted.length} curated item(s) for v${version} to releases/whats_new.json and RELEASE_NOTES.md.`);
}

function syncVersion(rawVersion, { keepBuild = false } = {}) {
  if (!rawVersion) {
    fail('Usage: sync-version <version> [--keep-build]');
  }
  const version = rawVersion.trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    fail(`Invalid semver "${version}". Expected X.Y.Z`);
  }

  const pkgPath = path.resolve('package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.version = version;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

  const pubspecPath = path.resolve('apps/mobile/pubspec.yaml');
  const pubspec = fs.readFileSync(pubspecPath, 'utf8');
  const match = pubspec.match(/^version:\s*(\d+\.\d+\.\d+)\+(\d+)\s*$/m);
  if (!match) {
    fail('Could not parse version: X.Y.Z+BUILD in apps/mobile/pubspec.yaml');
  }
  const nextBuild = keepBuild ? Number(match[2]) : Number(match[2]) + 1;
  const updatedPubspec = pubspec.replace(
    /^version:\s*\d+\.\d+\.\d+\+\d+\s*$/m,
    `version: ${version}+${nextBuild}`
  );
  fs.writeFileSync(pubspecPath, updatedPubspec);

  console.log(`Synced package.json (${version}) and apps/mobile/pubspec.yaml (${version}+${nextBuild}).`);
}

function verifyParity() {
  const diff = run('git diff origin/develop');
  if (diff) {
    fail('Tree parity check FAILED: current HEAD differs from origin/develop!');
  }
  console.log('Tree parity check PASSED: HEAD matches origin/develop byte-for-byte.');
}

function resetDevelop(oldDevelopSha) {
  if (!oldDevelopSha || !/^[0-9a-f]{7,40}$/i.test(oldDevelopSha)) {
    fail('Usage: reset-develop <old-develop-sha>');
  }
  const mainSha = run('git rev-parse main');
  console.log(`Resetting local develop -> main (${mainSha})...`);
  execFileSync('git', ['branch', '-f', 'develop', 'main'], { stdio: 'inherit' });
  console.log(`Pushing develop with --force-with-lease=develop:${oldDevelopSha}...`);
  execFileSync(
    'git',
    ['push', `--force-with-lease=develop:${oldDevelopSha}`, 'origin', 'develop'],
    { stdio: 'inherit' }
  );
  console.log('Successfully reset origin/develop to main.');
}

const [cmd, ...args] = process.argv.slice(2);
switch (cmd) {
  case 'preflight':
    preflight();
    break;
  case 'validate-whats-new':
    if (!args[0]) fail('Usage: validate-whats-new <items-json-path> [--strict]');
    validateItems(loadItemsFile(args[0]), { strict: args.includes('--strict') });
    break;
  case 'apply-whats-new':
    applyWhatsNew(args[0], args[1]);
    break;
  case 'sync-version':
    syncVersion(args[0], { keepBuild: args.includes('--keep-build') });
    break;
  case 'verify-parity':
    verifyParity();
    break;
  case 'reset-develop':
    resetDevelop(args[0]);
    break;
  default:
    console.log(`Usage: node scripts/release-to-main.mjs <command> [args]

Commands:
  preflight                              Check branches, open PRs, changed surfaces, and OLD_DEVELOP_SHA
  validate-whats-new <file> [--strict]   Validate curated What's New JSON & check jargon
  apply-whats-new <version> <file>       Write releases/whats_new.json, bump manifest.json, write RELEASE_NOTES.md
  sync-version <version> [--keep-build]  Update package.json and apps/mobile/pubspec.yaml
  verify-parity                          Verify current HEAD matches origin/develop byte-for-byte
  reset-develop <old-develop-sha>        Reset develop to main and push with --force-with-lease`);
    process.exit(cmd ? 1 : 0);
}

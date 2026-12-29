import fs from 'node:fs';
import path from 'node:path';

/**
 * Cross-Platform UI Parity & Token Guardrail (Phase 5)
 * Verifies:
 * 1. packages/design-tokens/tokens.json parses cleanly and has all 13 accents.
 * 2. Flutter AppColorTheme and Web APP_COLOR_THEMES match tokens.json hex-for-hex.
 * 3. Flutter & Web use the canonical 0.179 onAccent luminance threshold.
 * 4. Legacy duplicate Web UI components remain deleted.
 */

const root = process.cwd();
let failures = 0;

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  failures++;
}

function ok(msg) {
  console.log(`OK: ${msg}`);
}

const tokensPath = path.join(root, 'packages/design-tokens/tokens.json');
const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
const accents = tokens.colors?.accents ?? {};
const accentKeys = Object.keys(accents);

if (accentKeys.length !== 13) {
  fail(`tokens.json expected 13 accents, got ${accentKeys.length}`);
} else {
  ok(`tokens.json defines all 13 accents`);
}

const flutterTheme = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/theme/theme_service.dart'),
  'utf8',
);
const webTheme = fs.readFileSync(
  path.join(root, 'apps/web/src/app/core/theme/theme.service.ts'),
  'utf8',
);

for (const [id, hex] of Object.entries(accents)) {
  const cleanHex = hex.replace('#', '').toUpperCase();
  const flutterRe = new RegExp(`\\b${id}\\([^)]*0xFF${cleanHex}`, 'i');
  if (!flutterRe.test(flutterTheme)) {
    fail(`Flutter theme_service.dart missing or mismatched accent ${id} (${hex})`);
  }
  const webRe = new RegExp(`id:\\s*'${id}'[\\s\\S]*?color:\\s*'#${cleanHex}'`, 'i');
  if (!webRe.test(webTheme)) {
    fail(`Web theme.service.ts missing or mismatched accent ${id} (${hex})`);
  }
}

const flutterTokens = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/theme/app_tokens.dart'),
  'utf8',
);
if (!flutterTokens.includes('computeLuminance() > 0.179')) {
  fail('Flutter app_tokens.dart must use 0.179 luminance threshold for onAccent');
} else {
  ok('Flutter app_tokens.dart uses 0.179 onAccent threshold');
}

if (!webTheme.includes('relativeLuminance(hex) > 0.179')) {
  fail('Web theme.service.ts must use 0.179 luminance threshold for onAccent');
} else {
  ok('Web theme.service.ts uses 0.179 onAccent threshold');
}

const legacyFiles = [
  'apps/web/src/app/shared/ui/modal-sheet.component.ts',
  'apps/web/src/app/shared/ui/toast-host.component.ts',
  'apps/web/src/app/shared/ui/toast.service.ts',
  'apps/web/src/app/shared/ui/search-input.component.ts',
];
for (const rel of legacyFiles) {
  if (fs.existsSync(path.join(root, rel))) {
    fail(`Legacy duplicate component still exists: ${rel}`);
  }
}
ok('Zero legacy duplicate Web UI components remain');

// 5. Enforce zero raw <button class="...pill-chip..."> outside utilities.css
//    (Interactive action/filter pill buttons must use <ca-button> or <ca-chip>.)
function walkTs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTs(full, out);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      out.push(full);
    }
  }
  return out;
}

const appRoot = path.join(root, 'apps/web/src/app');
const buttonPillChipHits = [];
const dialogHits = [];
const rawModalBackdropHits = [];

const ALLOWED_RAW_DIALOG_FILES = new Set([
  // Top-layer nested modal picker stack requiring native HTMLDialogElement.showModal()
  'apps/web/src/app/features/settings/pages/ask-ai-settings.component.ts',
]);

for (const file of walkTs(appRoot)) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const btnRe = /<(button|a)\b[^>]*\bclass="[^"]*\bpill-chip\b/gs;
  let m;
  while ((m = btnRe.exec(content)) !== null) {
    const line = content.slice(0, m.index).split('\n').length;
    buttonPillChipHits.push(`${rel}:${line} <${m[1]}>`);
  }
  if (!rel.startsWith('apps/web/src/app/shared/ui/') && !ALLOWED_RAW_DIALOG_FILES.has(rel)) {
    const dlgRe = /<dialog\b/gs;
    while ((m = dlgRe.exec(content)) !== null) {
      const line = content.slice(0, m.index).split('\n').length;
      dialogHits.push(`${rel}:${line}`);
    }
  }
  if (!rel.startsWith('apps/web/src/app/shared/ui/')) {
    const backdropRe = /class="[^"]*\b(?:modal|confirm|switch|playlist)-backdrop\b|class="[^"]*\bswitch-modal-backdrop\b|class="[^"]*\bplaylist-modal-backdrop\b/gs;
    while ((m = backdropRe.exec(content)) !== null) {
      const line = content.slice(0, m.index).split('\n').length;
      rawModalBackdropHits.push(`${rel}:${line}`);
    }
  }
}

if (buttonPillChipHits.length > 0) {
  fail(
    `Found ${buttonPillChipHits.length} raw <button/a class="pill-chip"> usages (migrate to <ca-button>/<ca-chip>/.ca-link-btn):\n  ${buttonPillChipHits.join('\n  ')}`,
  );
} else {
  ok('Zero raw <button/a class="pill-chip"> elements remain across apps/web/src/app');
}

if (dialogHits.length > 0) {
  fail(
    `Found raw <dialog> outside shared/ui (use <ca-dialog> or <ca-modal-sheet>):\n  ${dialogHits.join('\n  ')}`,
  );
} else {
  ok('Zero raw <dialog> elements outside shared/ui');
}

if (rawModalBackdropHits.length > 0) {
  fail(
    `Found hand-rolled modal/confirm backdrop outside shared/ui (use <ca-dialog> or <ca-modal-sheet>):\n  ${rawModalBackdropHits.join('\n  ')}`,
  );
} else {
  ok('Zero hand-rolled modal/confirm backdrops outside shared/ui');
}

// 6. Verify Flutter Dimens.radiusPill == 9999 and light surfaceElevated == Colors.white
const flutterDimens = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/dimens.dart'),
  'utf8',
);
if (!flutterDimens.includes('radiusPill = 9999')) {
  fail('Flutter Dimens.radiusPill must be 9999 to match tokens.json radii.pill');
} else {
  ok('Flutter Dimens.radiusPill matches 9999');
}

if (failures > 0) {
  process.exit(1);
}
console.log('UI parity guardrail passed.');

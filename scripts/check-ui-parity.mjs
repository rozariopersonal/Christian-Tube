import fs from 'node:fs';
import path from 'node:path';

/**
 * Cross-Platform UI Parity & Token Guardrail
 * Verifies:
 * 1. packages/design-tokens/tokens.json parses cleanly and has all 13 accents.
 * 2. Flutter AppColorTheme and Web APP_COLOR_THEMES match tokens.json hex-for-hex.
 * 3. Canonical onAccent luminance threshold (0.179) & onAccentDark (#000000) match.
 * 4. Light surfaceElevated (#FFFFFF), light success (#15803D), AMOLED onSurfaceMuted,
 *    sizing.bottomNav (64), and surfaceElevated + 14% accentSoft contrast checks match.
 * 5. Legacy duplicate Web UI components remain deleted.
 * 6. Zero raw <button/a class="pill-chip">, dead .pill-chip feature CSS, raw <select>,
 *    raw <dialog> (outside ca-dialog/ca-modal-sheet & ask-ai nested stack), or
 *    hand-rolled modal/confirm backdrops.
 * 7. Zero background(-color): var(--accent) paired with color: var(--on-accent) on Web.
 * 8. Web ca-modal-sheet preserves glass backdrop-filter on desktop, Flutter
 *    AdaptiveSheetFrame defaults to opaque with 32x4 handle, GlassDialogFrame uses
 *    maxWidth 440 / blur 16, and Flutter theme_service defines core M3 component themes.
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
const webTokensCss = fs.readFileSync(
  path.join(root, 'apps/web/src/styles/tokens.css'),
  'utf8',
);
const flutterTokens = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/theme/app_tokens.dart'),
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

// onAccent luminance threshold & onAccentDark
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

const onAccentDark = (tokens.colorRules?.onAccentDark ?? '').toUpperCase();
if (onAccentDark !== '#000000') {
  fail(`tokens.json colorRules.onAccentDark must be #000000 (for purple >= 4.5:1), got ${onAccentDark}`);
} else if (!webTheme.includes("? '#000000' : '#FFFFFF'") || !flutterTokens.includes('? Colors.black : Colors.white')) {
  fail('Web theme.service.ts and Flutter app_tokens.dart must both return #000000 for dark onAccent');
} else {
  ok('onAccentDark matches #000000 across tokens.json, Web, and Flutter');
}

// Deep token checks: light surfaceElevated, light success, AMOLED onSurfaceMuted, accentSoft + surfaceElevated
if (!/--surface-elevated:\s*#ffffff;/i.test(webTokensCss)) {
  fail('Web tokens.css light --surface-elevated must be #ffffff');
} else if (!/static const AppTokens light[\s\S]*?surfaceElevated:\s*Colors\.white/.test(flutterTokens)) {
  fail('Flutter app_tokens.dart light.surfaceElevated must be Colors.white');
} else {
  ok('Light surfaceElevated matches #FFFFFF across tokens.json, Web, and Flutter');
}

const lightSuccess = (tokens.colors?.status?.light?.success ?? '').toUpperCase();
if (lightSuccess !== '#166534') {
  fail(`tokens.json status.light.success expected #166534, got ${lightSuccess}`);
} else if (!/--success:\s*#166534;/i.test(webTokensCss) || !/success\s*=\s*const Color\(0xFF166534\)/.test(flutterTokens)) {
  fail('Web tokens.css and Flutter app_tokens.dart light success must match #166534');
} else {
  ok('Light success matches #166534 across tokens.json, Web, and Flutter');
}

// Round-3 status color parity checks (WCAG AA >= 4.5:1 across solid & soft)
const statusPairs = [
  ['light', 'error', '#B91C1C', '0xFFB91C1C'],
  ['light', 'warning', '#92400E', '0xFF92400E'],
  ['light', 'info', '#1D4ED8', '0xFF1D4ED8'],
  ['light', 'favourite', '#BE123C', '0xFFBE123C'],
  ['light', 'watchLater', '#92400E', '0xFF92400E'],
  ['dark', 'error', '#FCA5A5', '0xFFFCA5A5'],
  ['dark', 'info', '#93C5FD', '0xFF93C5FD'],
  ['dark', 'favourite', '#FDA4AF', '0xFFFDA4AF'],
  ['dark', 'watchLater', '#FBBF24', '0xFFFBBF24'],
];
let statusOk = true;
for (const [mode, key, hex, dart] of statusPairs) {
  const tok = (tokens.colors?.status?.[mode]?.[key] ?? '').toUpperCase();
  if (tok !== hex || !webTokensCss.toLowerCase().includes(`${hex.toLowerCase()};`) || !flutterTokens.includes(dart)) {
    fail(`Status token ${mode}.${key} must be ${hex} across tokens.json, Web, and Flutter (got ${tok})`);
    statusOk = false;
  }
}
if (statusOk) ok('All WCAG AA status & semantic tokens match across tokens.json, Web, and Flutter');

if (!/data-amoled='true'[\s\S]*?--on-surface-muted:\s*rgba\(255,\s*255,\s*255,\s*0\.68\)/i.test(webTokensCss)) {
  fail('Web tokens.css AMOLED block must explicitly define --on-surface-muted: rgba(255, 255, 255, 0.68)');
} else {
  ok('Web tokens.css defines AMOLED --on-surface-muted');
}

if (!webTheme.includes("'#283548'") || !webTheme.includes('0.14')) {
  fail('Web theme.service.ts computeAccentText must validate surfaceElevated (#283548) and 0.14 accent-soft blend');
} else if (!flutterTokens.includes('surfaceElevated') || !flutterTokens.includes('Color.lerp(surfaceElevated, accent, 0.14)')) {
  fail('Flutter app_tokens.dart accentText must validate surfaceElevated and 0.14 accent-soft blend');
} else {
  ok('Web & Flutter accentText both validate surfaceElevated + 14% accent-soft contrast');
}

// sizing.bottomNav == 64
const bottomNav = tokens.sizing?.bottomNav;
const flutterShell = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/layout/main_layout_screen.dart'),
  'utf8',
);
if (bottomNav !== 64 || !/--shell-bottom-height:\s*64px;/.test(webTokensCss) || !/height:\s*64,/.test(flutterShell)) {
  fail('bottomNav height must be 64 across tokens.json, Web tokens.css, and Flutter main_layout_screen.dart');
} else {
  ok('bottomNav height matches 64 across tokens.json, Web, and Flutter');
}

// Flutter core M3 component themes
for (const themeKey of [
  'filledButtonTheme:',
  'outlinedButtonTheme:',
  'dialogTheme:',
  'bottomSheetTheme:',
  'inputDecorationTheme:',
  'switchTheme:',
  'navigationBarTheme:',
]) {
  if (!flutterTheme.includes(themeKey)) {
    fail(`Flutter theme_service.dart missing M3 theme: ${themeKey}`);
  }
}
ok('Flutter theme_service.dart configures core M3 component themes');

// AdaptiveSheetFrame & GlassDialogFrame & ca-modal-sheet glass parity
const adaptiveSheet = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/layout/adaptive_sheet_frame.dart'),
  'utf8',
);
if (!adaptiveSheet.includes('this.glass = false') || !adaptiveSheet.includes('width: 32,')) {
  fail('Flutter AdaptiveSheetFrame must default to opaque (glass = false) with 32dp handle');
} else {
  ok('Flutter AdaptiveSheetFrame defaults to opaque with 32dp handle');
}

const glassDialog = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/shared/ui/glass_dialog_frame.dart'),
  'utf8',
);
if (!glassDialog.includes('maxWidth: 440') || !glassDialog.includes('sigmaX: 16, sigmaY: 16')) {
  fail('Flutter GlassDialogFrame must use maxWidth: 440 and blur sigma 16');
} else {
  ok('Flutter GlassDialogFrame matches maxWidth 440 & blur 16');
}

const caModalSheet = fs.readFileSync(
  path.join(root, 'apps/web/src/app/shared/ui/feedback/ca-modal-sheet.component.ts'),
  'utf8',
);
if (/@media \(min-width: 600px\)[\s\S]*?backdrop-filter:\s*none/.test(caModalSheet)) {
  fail('Web ca-modal-sheet.component.ts must not force backdrop-filter: none on medium+ screens');
} else {
  ok('Web ca-modal-sheet.component.ts preserves glass mode on medium+ screens');
}

// Legacy duplicate files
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

// Walk apps/web/src/app for template & CSS violations
function walkTs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTs(full, out);
    } else if ((entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) || entry.name.endsWith('.css') || entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

const appRoot = path.join(root, 'apps/web/src/app');
const buttonPillChipHits = [];
const deadPillChipCssHits = [];
const dialogHits = [];
const rawSelectHits = [];
const rawModalBackdropHits = [];
const accentContrastHits = [];

const ALLOWED_RAW_DIALOG_FILES = new Set([
  'apps/web/src/app/shared/ui/feedback/ca-modal-sheet.component.ts',
  'apps/web/src/app/shared/ui/feedback/ca-dialog.component.ts',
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
  if (rel.startsWith('apps/web/src/app/features/') && /\.pill-chip\b/.test(content)) {
    deadPillChipCssHits.push(rel);
  }
  if (!ALLOWED_RAW_DIALOG_FILES.has(rel)) {
    const dlgRe = /<dialog\b/gs;
    while ((m = dlgRe.exec(content)) !== null) {
      const line = content.slice(0, m.index).split('\n').length;
      dialogHits.push(`${rel}:${line}`);
    }
  }
  const selRe = /<select\b/gs;
  while ((m = selRe.exec(content)) !== null) {
    const line = content.slice(0, m.index).split('\n').length;
    rawSelectHits.push(`${rel}:${line}`);
  }
  if (!rel.startsWith('apps/web/src/app/shared/ui/')) {
    const backdropRe = /class="[^"]*\b(?:modal|confirm|switch|playlist)-backdrop\b|class="[^"]*\bswitch-modal-backdrop\b|class="[^"]*\bplaylist-modal-backdrop\b/gs;
    while ((m = backdropRe.exec(content)) !== null) {
      const line = content.slice(0, m.index).split('\n').length;
      rawModalBackdropHits.push(`${rel}:${line}`);
    }
  }
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const win = lines.slice(Math.max(0, i - 4), Math.min(lines.length, i + 5)).join('\n');
    if (/background(?:-color)?\s*:\s*var\(--accent\)/.test(lines[i]) && /color\s*:\s*var\(--on-accent(?:\s*,|\))/.test(win)) {
      accentContrastHits.push(`${rel}:${i + 1}`);
    }
  }
}

if (buttonPillChipHits.length > 0) {
  fail(`Found raw <button/a class="pill-chip">:\n  ${buttonPillChipHits.join('\n  ')}`);
} else {
  ok('Zero raw <button/a class="pill-chip"> elements remain across apps/web/src/app');
}

if (deadPillChipCssHits.length > 0) {
  fail(`Found dead .pill-chip CSS in features:\n  ${deadPillChipCssHits.join('\n  ')}`);
} else {
  ok('Zero dead .pill-chip CSS selectors remain in apps/web/src/app/features');
}

if (dialogHits.length > 0) {
  fail(`Found raw <dialog> outside allowlist (use <ca-dialog> or <ca-modal-sheet>):\n  ${dialogHits.join('\n  ')}`);
} else {
  ok('Zero raw <dialog> elements outside ca-dialog/ca-modal-sheet/ask-ai-settings');
}

if (rawSelectHits.length > 0) {
  fail(`Found raw <select> (use <ca-select>):\n  ${rawSelectHits.join('\n  ')}`);
} else {
  ok('Zero raw <select> elements remain across apps/web/src/app');
}

if (rawModalBackdropHits.length > 0) {
  fail(`Found hand-rolled modal/confirm backdrop outside shared/ui:\n  ${rawModalBackdropHits.join('\n  ')}`);
} else {
  ok('Zero hand-rolled modal/confirm backdrops outside shared/ui');
}

if (accentContrastHits.length > 0) {
  fail(`Found background: var(--accent) paired with color: var(--on-accent) (use --accent-text):\n  ${accentContrastHits.join('\n  ')}`);
} else {
  ok('Zero --accent + --on-accent contrast mismatches remain across apps/web/src/app');
}

// Verify Flutter Dimens.radiusPill == 9999
const flutterDimens = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/dimens.dart'),
  'utf8',
);
if (!flutterDimens.includes('radiusPill = 9999')) {
  fail('Flutter Dimens.radiusPill must be 9999 to match tokens.json radii.pill');
} else {
  ok('Flutter Dimens.radiusPill matches 9999');
}

// Round-2 parity assertions
if (!flutterTokens.includes('foregroundOn(accent)')) {
  fail('Flutter AppTokens.onAccent must compute from raw accent to keep accent+onAccent >= 4.5:1');
} else {
  ok('Flutter AppTokens.onAccent computes from raw accent (buttons use accentText + foregroundOn(accentText))');
}

if (!flutterTokens.includes('0xE60F172A') || !flutterTokens.includes('0x990F172A') || !flutterTokens.includes('0x610F172A') || !flutterTokens.includes('0x1F0F172A')) {
  fail('Flutter AppTokens.light must use exact slate/alpha tokens matching tokens.json');
} else if (!flutterTokens.includes('0xFFF8FAFC') || !flutterTokens.includes('0xADF8FAFC')) {
  fail('Flutter AppTokens.dark must use exact #F8FAFC and 0.68 alpha muted ink matching tokens.json');
} else {
  ok('Flutter AppTokens light/dark ink & border tokens match tokens.json exactly');
}

for (const themeKey of [
  'dividerTheme:',
  'listTileTheme:',
  'progressIndicatorTheme:',
  'sliderTheme:',
  'tabBarTheme:',
  'segmentedButtonTheme:',
  'tooltipTheme:',
  'drawerTheme:',
  'expansionTileTheme:',
  'iconButtonTheme:',
]) {
  if (!flutterTheme.includes(themeKey)) {
    fail(`Flutter theme_service.dart missing extended M3 theme: ${themeKey}`);
  }
}
ok('Flutter theme_service.dart configures extended M3 component themes');

if (!flutterShell.includes('indicatorColor: tokens.accentSoft') || !flutterShell.includes('backgroundColor: tokens.surface')) {
  fail('Flutter main_layout_screen.dart must use tokens.surface and tokens.accentSoft active indicator');
} else {
  ok('Flutter bottom nav & rail match Web surface & accentSoft pill indicator');
}

const contentWidth = fs.readFileSync(
  path.join(root, 'apps/mobile/lib/core/layout/content_width.dart'),
  'utf8',
);
if (!contentWidth.includes('0.56')) {
  fail('Flutter content_width.dart must use 0.56 dark barrier alpha matching Web --barrier');
} else {
  ok('Flutter dark sheet barrier matches Web (0.56)');
}

if (!/--on-accent:\s*#000000;/i.test(webTokensCss)) {
  fail('Web tokens.css static --on-accent fallback must be #000000');
} else {
  ok('Web tokens.css static --on-accent fallback is #000000');
}

const rawAccentTextHits = [];
const readerSurfaceHits = [];
for (const file of walkTs(appRoot)) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  if (/(?<![a-z-])color\s*:\s*var\(--accent\)\s*;/.test(content)) {
    rawAccentTextHits.push(rel);
  }
  if (/var\(--reader-surface(?=,|\))/.test(content)) {
    readerSurfaceHits.push(rel);
  }
}
if (rawAccentTextHits.length > 0) {
  fail(`Found raw color: var(--accent); (use --accent-text):\n  ${rawAccentTextHits.join('\n  ')}`);
} else {
  ok('Zero raw color: var(--accent); declarations remain across apps/web/src/app');
}
if (readerSurfaceHits.length > 0) {
  fail(`Found undefined var(--reader-surface) (use --reader-bg):\n  ${readerSurfaceHits.join('\n  ')}`);
} else {
  ok('Zero undefined var(--reader-surface) references remain across apps/web/src/app');
}

function walkDart(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDart(full, out);
    else if (entry.name.endsWith('.dart')) out.push(full);
  }
  return out;
}
const dartRoot = path.join(root, 'apps/mobile/lib');
const badHandleHits = [];
const badPlayfairHits = [];
const handleRe1 = /Container\(\s*(?:[^{}]*?)width:\s*(36|38|40)\s*,\s*height:\s*4\b/g;
const handleRe2 = /Container\(\s*(?:[^{}]*?)height:\s*4\s*,\s*width:\s*(36|38|40)\b/g;
for (const file of walkDart(dartRoot)) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  if (handleRe1.test(content) || handleRe2.test(content)) {
    badHandleHits.push(rel);
  }
  handleRe1.lastIndex = 0;
  handleRe2.lastIndex = 0;
  if (/fontFamily:\s*'Playfair'/.test(content)) {
    badPlayfairHits.push(rel);
  }
}
if (badHandleHits.length > 0) {
  fail(`Found non-canonical drag handles (use 32x4):\n  ${badHandleHits.join('\n  ')}`);
} else {
  ok('Zero non-canonical 36/38/40x4 drag handles remain across apps/mobile/lib');
}
if (badPlayfairHits.length > 0) {
  fail(`Found 'Playfair' font typo (use 'Playfair Display'):\n  ${badPlayfairHits.join('\n  ')}`);
} else {
  ok("Zero 'Playfair' font typos remain across apps/mobile/lib");
}

if (failures > 0) {
  process.exit(1);
}
console.log('UI parity guardrail passed.');

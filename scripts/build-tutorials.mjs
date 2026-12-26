import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SRC = resolve(SCRIPT_DIR, '..', 'apps', 'mobile', 'tutorials');
const DEFAULT_OUT = resolve(SCRIPT_DIR, '..', 'apps', 'mobile', 'assets', 'tutorials');

const MARKER_CLASSES = new Set([
  'ai-sparkle', 'anim-enter', 'attn-pulse', 'beat-btn', 'ch-pill',
  'cursor-blink', 'eq-1', 'eq-2', 'eq-3', 'fab-pop', 'focus-ring-glow',
  'hub-tab-btn', 'no-scrollbar', 'sheet-enter', 'shimmer-box',
  'spin-loader', 'stagger-item', 'tap-confirm', 'theme-btn',
]);

const SPACING = {
  0: '0px', px: '1px', 0.5: '0.125rem', 1: '0.25rem', 1.5: '0.375rem',
  2: '0.5rem', 2.5: '0.625rem', 3: '0.75rem', 3.5: '0.875rem',
  4: '1rem', 5: '1.25rem', 6: '1.5rem', 7: '1.75rem', 8: '2rem',
  9: '2.25rem', 10: '2.5rem', 11: '2.75rem', 12: '3rem', 14: '3.5rem',
  16: '4rem', 20: '5rem', 24: '6rem',
};

const FRACTIONS = {
  '1/2': '50%', '1/3': '33.333333%', '2/3': '66.666667%',
  '1/4': '25%', '3/4': '75%', '2/5': '40%', '3/5': '60%', '4/5': '80%',
  full: '100%',
};

const STATIC_RULES = {
  antialiased: '-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale',
  hidden: 'display:none',
  block: 'display:block',
  'inline-block': 'display:inline-block',
  inline: 'display:inline',
  flex: 'display:flex',
  'inline-flex': 'display:inline-flex',
  grid: 'display:grid',
  relative: 'position:relative',
  absolute: 'position:absolute',
  'inset-0': 'inset:0px',
  'flex-1': 'flex:1 1 0%',
  'flex-col': 'flex-direction:column',
  'flex-row': 'flex-direction:row',
  'flex-wrap': 'flex-wrap:wrap',
  'shrink-0': 'flex-shrink:0',
  'items-center': 'align-items:center',
  'items-start': 'align-items:flex-start',
  'items-end': 'align-items:flex-end',
  'items-stretch': 'align-items:stretch',
  'justify-between': 'justify-content:space-between',
  'justify-center': 'justify-content:center',
  'justify-end': 'justify-content:flex-end',
  'mx-auto': 'margin-left:auto;margin-right:auto',
  'min-w-0': 'min-width:0px',
  'max-w-6xl': 'max-width:72rem',
  'aspect-video': 'aspect-ratio:16/9',
  'object-cover': 'object-fit:cover',
  'overflow-hidden': 'overflow:hidden',
  'overflow-x-auto': 'overflow-x:auto',
  'overflow-y-auto': 'overflow-y:auto',
  'cursor-pointer': 'cursor:pointer',
  'select-none': 'user-select:none',
  'pointer-events-none': 'pointer-events:none',
  'pointer-events-auto': 'pointer-events:auto',
  truncate: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap',
  'line-clamp-2': 'overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2',
  'whitespace-pre-line': 'white-space:pre-line',
  'align-middle': 'vertical-align:middle',
  'tabular-nums': 'font-variant-numeric:tabular-nums',
  'font-bold': 'font-weight:700',
  'font-semibold': 'font-weight:600',
  'font-medium': 'font-weight:500',
  'font-serif': 'font-family:ui-serif,Georgia,Cambria,"Times New Roman",Times,serif',
  'font-mono': 'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace',
  italic: 'font-style:italic',
  uppercase: 'text-transform:uppercase',
  underline: 'text-decoration-line:underline',
  'decoration-2': 'text-decoration-thickness:2px',
  'decoration-dotted': 'text-decoration-style:dotted',
  'underline-offset-2': 'text-underline-offset:2px',
  'underline-offset-4': 'text-underline-offset:4px',
  'text-left': 'text-align:left',
  'text-center': 'text-align:center',
  'text-xs': 'font-size:0.75rem;line-height:1rem',
  'text-sm': 'font-size:0.875rem;line-height:1.25rem',
  'text-base': 'font-size:1rem;line-height:1.5rem',
  'text-lg': 'font-size:1.125rem;line-height:1.75rem',
  'text-xl': 'font-size:1.25rem;line-height:1.75rem',
  'text-2xl': 'font-size:1.5rem;line-height:2rem',
  'text-white': 'color:#ffffff',
  'bg-white': 'background-color:#ffffff',
  'leading-tight': 'line-height:1.25',
  'leading-snug': 'line-height:1.375',
  'leading-relaxed': 'line-height:1.625',
  'tracking-tight': 'letter-spacing:-0.025em',
  'tracking-wider': 'letter-spacing:0.05em',
  border: 'border-width:1px',
  'border-2': 'border-width:2px',
  'border-4': 'border-width:4px',
  'border-t': 'border-top-width:1px',
  'border-b': 'border-bottom-width:1px',
  'border-white': 'border-color:#ffffff',
  'border-slate-200': 'border-color:#e2e8f0',
  'border-t-transparent': 'border-top-color:transparent',
  rounded: 'border-radius:0.25rem',
  'rounded-md': 'border-radius:0.375rem',
  'rounded-lg': 'border-radius:0.5rem',
  'rounded-xl': 'border-radius:0.75rem',
  'rounded-2xl': 'border-radius:1rem',
  'rounded-t-2xl': 'border-top-left-radius:1rem;border-top-right-radius:1rem',
  'rounded-full': 'border-radius:9999px',
  shadow: 'box-shadow:0 1px 3px 0 rgba(0,0,0,0.12),0 1px 2px -1px rgba(0,0,0,0.1)',
  'shadow-sm': 'box-shadow:0 1px 2px 0 rgba(0,0,0,0.08)',
  'shadow-md': 'box-shadow:0 4px 6px -1px rgba(0,0,0,0.15),0 2px 4px -2px rgba(0,0,0,0.1)',
  'shadow-lg': 'box-shadow:0 10px 15px -3px rgba(0,0,0,0.22),0 4px 6px -4px rgba(0,0,0,0.15)',
  'shadow-xl': 'box-shadow:0 20px 25px -5px rgba(0,0,0,0.25),0 8px 10px -6px rgba(0,0,0,0.2)',
  'shadow-2xl': 'box-shadow:0 25px 50px -12px rgba(0,0,0,0.4)',
  transition: 'transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform;transition-timing-function:cubic-bezier(0.4,0,0.2,1);transition-duration:150ms',
  'transition-all': 'transition-property:all;transition-timing-function:cubic-bezier(0.4,0,0.2,1);transition-duration:150ms',
  'transition-colors': 'transition-property:color,background-color,border-color;transition-timing-function:cubic-bezier(0.4,0,0.2,1);transition-duration:150ms',
  'transition-opacity': 'transition-property:opacity;transition-timing-function:cubic-bezier(0.4,0,0.2,1);transition-duration:150ms',
  'transition-transform': 'transition-property:transform;transition-timing-function:cubic-bezier(0.4,0,0.2,1);transition-duration:150ms',
  'duration-150': 'transition-duration:150ms',
  'duration-200': 'transition-duration:200ms',
  'duration-300': 'transition-duration:300ms',
  '-translate-y-1/2': 'transform:translateY(-50%)',
  'ring-1': 'box-shadow:0 0 0 1px var(--ct-ring,var(--primary))',
  'divide-y': '/*child*/',
};

function escapeSelector(cls) {
  return cls.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
}

function resolveUtilityDecl(core) {
  if (STATIC_RULES[core]) return STATIC_RULES[core];
  const sp = (k) => SPACING[k];
  const sz = (k) => sp(k) || FRACTIONS[k] || (/^\[(.+)\]$/.exec(k)?.[1] ?? null);

  let m;
  if ((m = /^(-)?(m|p)([tblrxy])?-([0-9.]+|px|\[.+\])$/.exec(core))) {
    const neg = m[1] ? '-' : '';
    const prop = m[2] === 'm' ? 'margin' : 'padding';
    const val = m[4].startsWith('[') ? m[4].slice(1, -1) : sp(m[4]);
    if (!val) return null;
    const v = neg + val;
    const axis = m[3] || '';
    if (axis === '') return `${prop}:${v}`;
    if (axis === 'x') return `${prop}-left:${v};${prop}-right:${v}`;
    if (axis === 'y') return `${prop}-top:${v};${prop}-bottom:${v}`;
    const map = { t: 'top', b: 'bottom', l: 'left', r: 'right' };
    return `${prop}-${map[axis]}:${v}`;
  }
  if ((m = /^gap-([0-9.]+|px)$/.exec(core)) && sp(m[1])) return `gap:${sp(m[1])}`;
  if ((m = /^(w|h|min-h|max-w)-(.+)$/.exec(core))) {
    const val = sz(m[2]);
    if (!val) return null;
    const prop = { w: 'width', h: 'height', 'min-h': 'min-height', 'max-w': 'max-width' }[m[1]];
    return `${prop}:${val}`;
  }
  if ((m = /^(top|right|bottom|left)-([0-9./]+|px|\[.+\])$/.exec(core))) {
    const val = sz(m[2]);
    return val ? `${m[1]}:${val}` : null;
  }
  if ((m = /^grid-cols-(\d+)$/.exec(core))) return `grid-template-columns:repeat(${m[1]},minmax(0,1fr))`;
  if ((m = /^col-span-(\d+)$/.exec(core))) return `grid-column:span ${m[1]}/span ${m[1]}`;
  if ((m = /^z-(\d+)$/.exec(core))) return `z-index:${m[1]}`;
  if ((m = /^opacity-(\d+)$/.exec(core))) return `opacity:${Number(m[1]) / 100}`;
  if ((m = /^aspect-\[(.+)\]$/.exec(core))) return `aspect-ratio:${m[1]}`;
  if ((m = /^text-\[(.+)\]$/.exec(core))) {
    const inner = m[1];
    if (inner.startsWith('#') || inner.startsWith('var(')) return `color:${inner}`;
    return `font-size:${inner}`;
  }
  if ((m = /^bg-\[(.+)\]$/.exec(core))) return `background-color:${m[1]}`;
  if ((m = /^border-\[(.+)\]$/.exec(core))) return `border-color:${m[1]}`;
  if ((m = /^border-([tblr])-\[(.+)\]$/.exec(core))) {
    const map = { t: 'top', b: 'bottom', l: 'left', r: 'right' };
    return `border-${map[m[1]]}-width:${m[2]}`;
  }
  if ((m = /^ring-\[(.+)\]$/.exec(core))) return `--ct-ring:${m[1]}`;
  if ((m = /^rounded-(t-)?\[(.+)\]$/.exec(core))) {
    return m[1]
      ? `border-top-left-radius:${m[2]};border-top-right-radius:${m[2]}`
      : `border-radius:${m[2]}`;
  }
  if ((m = /^leading-\[(.+)\]$/.exec(core))) return `line-height:${m[1]}`;
  if ((m = /^tracking-\[(.+)\]$/.exec(core))) return `letter-spacing:${m[1]}`;
  return null;
}

export function extractClassTokens(text) {
  const tokens = new Set();
  for (const m of text.matchAll(/class="([^"]+)"/g)) {
    const raw = m[1];
    const outer = raw.replace(/\$\{[^}]+\}/g, ' ');
    for (const t of outer.split(/\s+/)) if (t) tokens.add(t);
    for (const expr of raw.matchAll(/\$\{([^}]+)\}/g)) {
      for (const lit of expr[1].matchAll(/'([^']+)'/g)) {
        for (const t of lit[1].split(/\s+/)) if (t) tokens.add(t);
      }
    }
  }
  return tokens;
}

function utilityCascadePriority(core) {
  if (core === 'hidden' || core === 'border-t-transparent') return 3;
  if (/^-?(m|p)[tblr]-/.test(core) || /^border-[tblr]/.test(core)) return 2;
  if (/^-?(m|p)[xy]-/.test(core) || /^rounded-[tblr]-/.test(core)) return 1;
  return 0;
}

export function compileUtilityCss(sources) {
  const tokens = new Set();
  for (const src of sources) {
    for (const t of extractClassTokens(src)) tokens.add(t);
  }
  // Common dynamic state tokens used in JS className assignments
  [
    'border-[var(--primary)]', 'bg-[var(--background)]', 'ring-1', 'ring-[var(--primary)]',
    'border-[var(--card-border)]', 'bg-[var(--card)]', 'hover:border-[var(--primary)]',
    'antialiased', 'm-0', 'p-0', 'text-[var(--foreground)]',
  ].forEach((t) => tokens.add(t));

  const base = [
    '*,::before,::after{box-sizing:border-box;border:0 solid var(--card-border,rgba(255,255,255,0.12))}',
    'html{line-height:1.5;-webkit-text-size-adjust:100%}',
    'body{margin:0;line-height:inherit}',
    'button,input{font-family:inherit;font-size:100%;color:inherit;background:transparent;padding:0;cursor:pointer}',
    'svg{display:block;vertical-align:middle}',
    'p,h1,h2{margin:0}',
  ];
  const normalRules = [];
  const smRules = [];
  const lgRules = [];
  const unknown = [];

  const sortedTokens = [...tokens].sort((a, b) => {
    const ca = a.includes(':') ? a.slice(a.indexOf(':') + 1) : a;
    const cb = b.includes(':') ? b.slice(b.indexOf(':') + 1) : b;
    const pa = utilityCascadePriority(ca);
    const pb = utilityCascadePriority(cb);
    return pa !== pb ? pa - pb : a.localeCompare(b);
  });

  for (const cls of sortedTokens) {
    if (MARKER_CLASSES.has(cls)) continue;
    let variant = '';
    let core = cls;
    if (cls.startsWith('sm:') || cls.startsWith('lg:') || cls.startsWith('hover:')) {
      const idx = cls.indexOf(':');
      variant = cls.slice(0, idx);
      core = cls.slice(idx + 1);
    }
    let m;
    if ((m = /^space-y-([0-9.]+)$/.exec(core)) && SPACING[m[1]]) {
      normalRules.push(`.${escapeSelector(cls)}>:not([hidden])~:not([hidden]){margin-top:${SPACING[m[1]]}}`);
      continue;
    }
    if (core === 'divide-y') {
      normalRules.push(`.${escapeSelector(cls)}>:not([hidden])~:not([hidden]){border-top-width:1px}`);
      continue;
    }
    const decl = resolveUtilityDecl(core);
    if (!decl) {
      unknown.push(cls);
      continue;
    }
    const sel = `.${escapeSelector(cls)}${variant === 'hover' ? ':hover' : ''}`;
    const rule = `${sel}{${decl}}`;
    if (variant === 'sm') smRules.push(rule);
    else if (variant === 'lg') lgRules.push(rule);
    else normalRules.push(rule);
  }

  if (unknown.length > 0) {
    throw new Error(`Unrecognized CSS utility class(es): ${unknown.join(', ')}`);
  }

  const out = [...base, ...normalRules];
  if (smRules.length) out.push(`@media(min-width:640px){${smRules.join('')}}`);
  if (lgRules.length) out.push(`@media(min-width:1024px){${lgRules.join('')}}`);
  return out.join('');
}

function collapseTemplateHtml(rawLiteral) {
  return rawLiteral
    .replace(/>\s+</g, '><')
    .replace(/^\s+/gm, '')
    .trim();
}

export function minifyJs(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  const canPrecedeRegex = (prev) => !prev || /[=(,[!:;?{}+\-*/%&|^~<>]/.test(prev);

  const scanTemplate = () => {
    let buf = '`';
    i++; // skip opening backtick
    let chunk = '';
    while (i < n) {
      const ch = code[i];
      if (ch === '\\') {
        chunk += ch + (code[i + 1] ?? '');
        i += 2;
      } else if (ch === '`') {
        const looksHtml = chunk.includes('<') && chunk.includes('>');
        buf += looksHtml ? chunk.replace(/>\s+</g, '><').replace(/\n\s*/g, ' ') : chunk;
        buf += '`';
        i++;
        break;
      } else if (ch === '$' && code[i + 1] === '{') {
        const looksHtml = chunk.includes('<') && chunk.includes('>');
        buf += looksHtml ? chunk.replace(/>\s+</g, '><').replace(/\n\s*/g, ' ') : chunk;
        chunk = '';
        buf += '${';
        i += 2;
        buf += scanExpr(1);
      } else {
        chunk += ch;
        i++;
      }
    }
    return buf;
  };

  const scanQuoted = (quote) => {
    let buf = quote;
    i++;
    while (i < n) {
      const ch = code[i];
      buf += ch;
      i++;
      if (ch === '\\' && i < n) { buf += code[i]; i++; }
      else if (ch === quote) break;
    }
    return buf;
  };

  const scanRegex = () => {
    let buf = '/';
    i++;
    let inClass = false;
    while (i < n) {
      const ch = code[i];
      buf += ch;
      i++;
      if (ch === '\\' && i < n) { buf += code[i]; i++; }
      else if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) break;
    }
    while (i < n && /[gimsuvy]/.test(code[i])) { buf += code[i]; i++; }
    return buf;
  };

  const scanExpr = (braceDepth = 0) => {
    let res = '';
    let lastNonWs = '';
    let needSpace = false;
    while (i < n) {
      const ch = code[i];
      if (/\s/.test(ch)) {
        needSpace = res.length > 0;
        i++;
        continue;
      }
      if (ch === '/' && code[i + 1] === '/') {
        i += 2;
        while (i < n && code[i] !== '\n') i++;
        needSpace = true;
        continue;
      }
      if (ch === '/' && code[i + 1] === '*') {
        i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
        i += 2;
        needSpace = true;
        continue;
      }
      if (ch === "'" || ch === '"') {
        if (needSpace && /[a-zA-Z0-9_$]/.test(lastNonWs)) res += ' ';
        const lit = scanQuoted(ch);
        res += lit;
        lastNonWs = ch;
        needSpace = false;
        continue;
      }
      if (ch === '`') {
        if (needSpace && /[a-zA-Z0-9_$]/.test(lastNonWs)) res += ' ';
        res += scanTemplate();
        lastNonWs = '`';
        needSpace = false;
        continue;
      }
      if (ch === '/' && canPrecedeRegex(lastNonWs)) {
        res += scanRegex();
        lastNonWs = '/';
        needSpace = false;
        continue;
      }
      if (braceDepth > 0) {
        if (ch === '{') braceDepth++;
        else if (ch === '}') {
          braceDepth--;
          if (braceDepth === 0) { i++; res += '}'; return res; }
        }
      }
      if (needSpace && /[a-zA-Z0-9_$]/.test(lastNonWs) && /[a-zA-Z0-9_$]/.test(ch)) {
        res += ' ';
      } else if (needSpace && lastNonWs === ')' && /[a-zA-Z0-9_$]/.test(ch)) {
        res += ' ';
      }
      res += ch;
      lastNonWs = ch;
      needSpace = false;
      i++;
    }
    return res;
  };

  out = scanExpr(0);
  // Collapse CSS-only newlines if clean
  new Function(out);
  return out;
}

function buildHtml({ title, scripts }) {
  const tags = scripts.map((s) => `<script src="${s}"></script>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${title}</title><link rel="stylesheet" href="./tutorials.min.css"></head><body class="bg-[var(--background)] text-[var(--foreground)] antialiased m-0 p-0"><div id="app-root"></div>${tags}</body></html>`;
}

export function buildTutorials({ sourceDir = DEFAULT_SRC, outDir = DEFAULT_OUT, quiet = false } = {}) {
  const clipsSrcDir = join(sourceDir, 'clips');
  const clipFiles = readdirSync(clipsSrcDir).filter((f) => f.endsWith('.js')).sort();
  const engineSrc = readFileSync(join(sourceDir, 'tutorial_engine.js'), 'utf8');
  const clipSources = clipFiles.map((f) => ({
    file: f,
    id: f.replace(/\.js$/, ''),
    code: readFileSync(join(clipsSrcDir, f), 'utf8'),
  }));

  const css = compileUtilityCss([engineSrc, ...clipSources.map((c) => c.code)]);
  const engineMin = minifyJs(engineSrc);
  const clipsMin = clipSources.map((c) => ({
    ...c,
    outName: `${c.id}.min.js`,
    codeMin: minifyJs(c.code),
  }));

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'clips'), { recursive: true });

  const written = [];
  const writeAsset = (rel, content) => {
    const abs = join(outDir, rel);
    writeFileSync(abs, content, 'utf8');
    const raw = Buffer.byteLength(content, 'utf8');
    const gz = gzipSync(content, { level: 9 }).length;
    written.push({ rel, raw, gz });
  };

  writeAsset('tutorials.min.css', css);
  writeAsset('tutorial_engine.min.js', engineMin);
  for (const c of clipsMin) {
    writeAsset(join('clips', c.outName).replace(/\\/g, '/'), c.codeMin);
  }

  const clipMeta = [
    { id: 'video_search', title: 'ChristianApp — Video Search Tutorial' },
    { id: 'bible_reader', title: 'ChristianApp — Bible Reader Tutorial' },
    { id: 'books', title: 'ChristianApp — Books Tutorial' },
    { id: 'articles', title: 'ChristianApp — Articles Tutorial' },
  ];

  // Inline mount snippet for each HTML entry
  const hubScripts = ['./tutorial_engine.min.js', ...clipsMin.map((c) => `./clips/${c.outName}`)];
  const hubHtml = buildHtml({
    title: 'ChristianApp — Interactive Tutorials',
    scripts: hubScripts,
  }).replace(
    '</body>',
    `<script>ChristianTutorialEngine.mount({clipIds:['video_search','bible_reader','books','articles'],defaultClipId:'video_search'});</script></body>`,
  );
  writeAsset('tutorial_hub.html', hubHtml);

  for (const meta of clipMeta) {
    const html = buildHtml({
      title: meta.title,
      scripts: ['./tutorial_engine.min.js', `./clips/${meta.id}.min.js`],
    }).replace(
      '</body>',
      `<script>ChristianTutorialEngine.mount({clipIds:['${meta.id}']});</script></body>`,
    );
    writeAsset(`${meta.id}.html`, html);
  }

  const totals = written.reduce((acc, w) => ({ raw: acc.raw + w.raw, gz: acc.gz + w.gz }), { raw: 0, gz: 0 });
  if (!quiet) {
    for (const w of written) {
      console.log(`  ${w.rel.padEnd(28)} raw: ${String(w.raw).padStart(6)} B | gzip: ${String(w.gz).padStart(5)} B`);
    }
    console.log(`✅ Built offline tutorial assets (${written.length} files): ${(totals.raw / 1024).toFixed(1)} KB raw | ${(totals.gz / 1024).toFixed(1)} KB gzipped -> ${outDir}`);
  }
  return { written, totals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildTutorials();
}

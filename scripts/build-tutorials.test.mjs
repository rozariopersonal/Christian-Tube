import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildTutorials, compileUtilityCss, minifyJs } from './build-tutorials.mjs';

test('minifyJs strips comments and whitespace while preserving strings and templates', () => {
  const src = `
    // single line comment
    const a = "hello // keep me";
    /* block comment */
    const b = \`<div class="px-2 py-1">\n      <span>\${a}</span>\n    </div>\`;
    function sum(x, y) { return x + y; }
  `;
  const min = minifyJs(src);
  assert.ok(!min.includes('single line comment'));
  assert.ok(!min.includes('block comment'));
  assert.ok(min.includes('hello // keep me'));
  assert.ok(min.includes('<div class="px-2 py-1"><span>${a}</span></div>'));
  assert.doesNotThrow(() => new Function(min));
});

test('compileUtilityCss generates rules in Tailwind cascade order and rejects unknown utilities', () => {
  const css = compileUtilityCss(['<div class="hidden inline-flex p-2 px-3 pb-1 py-2 sm:flex-row rounded-[24px] bg-[var(--card)]"></div>']);
  assert.ok(css.includes('padding-left:0.75rem'));
  assert.ok(css.includes('@media(min-width:640px)'));
  assert.ok(css.includes('border-radius:24px'));
  assert.ok(css.indexOf('.inline-flex{') < css.indexOf('.hidden{'));
  assert.ok(css.indexOf('.p-2{') < css.indexOf('.px-3{'));
  assert.ok(css.indexOf('.py-2{') < css.indexOf('.pb-1{'));
  assert.throws(() => compileUtilityCss(['<div class="not-a-real-tailwind-utility-xyz"></div>']), /Unrecognized/);
});

test('buildTutorials outputs zero-CDN offline minified assets and valid HTML/JS', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'ct-tut-build-'));
  try {
    const res = buildTutorials({ outDir, quiet: true });
    assert.ok(res.written.length >= 10);
    assert.ok(existsSync(join(outDir, 'tutorials.min.css')));
    assert.ok(existsSync(join(outDir, 'tutorial_engine.min.js')));
    assert.ok(existsSync(join(outDir, 'tutorial_hub.html')));

    for (const entry of ['tutorial_hub.html', 'video_search.html', 'bible_reader.html', 'books.html', 'articles.html']) {
      const html = readFileSync(join(outDir, entry), 'utf8');
      assert.ok(!html.includes('https://'), `${entry} must not reference external CDNs`);
      assert.ok(html.includes('./tutorials.min.css'));
      assert.ok(html.includes('./tutorial_engine.min.js'));
    }

    const engineCode = readFileSync(join(outDir, 'tutorial_engine.min.js'), 'utf8');
    new Function(engineCode);
    for (const clip of ['video_search', 'bible_reader', 'books', 'articles']) {
      new Function(readFileSync(join(outDir, 'clips', `${clip}.min.js`), 'utf8'));
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

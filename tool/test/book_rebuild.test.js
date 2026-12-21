const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { bookDirectory } = require('../lib/book_records');

test('builds and verifies offline books from the final chapter JSON', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cfc-rebuild-test-'));
  const stage = path.join(tmp, 'stage');
  const baseline = path.join(tmp, 'baseline');
  const books = [
    { id: 'sample', lang: 'en', title: 'Sample', author: 'Author' },
    { id: 'ta_scan', lang: 'ta', title: 'தமிழ்', author: 'Author' },
  ];
  function write(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
  }
  try {
    for (const root of [path.join(baseline, 'books'), path.join(stage, 'releases', 'books')]) {
      write(path.join(root, 'catalog.json'), books);
      for (const book of books) {
        const dir = bookDirectory(root, book);
        write(path.join(dir, 'toc.json'), { id: book.id, totalPages: 1, chapters: [
          { chapterIndex: 1, title: 'Chapter', startPage: 1, startLine: 1, endPage: 1, endLine: 1 },
        ] });
        write(path.join(dir, 'chapters', '1.json'), [{ page: 1, line: 1,
          contentType: book.lang === 'ta' ? 'img' : 'p', text: book.lang === 'ta' ? 'p1.jpg' : 'A complete paragraph.' }]);
        if (book.lang === 'ta') {
          fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
          fs.writeFileSync(path.join(dir, 'pages', 'p1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
        }
      }
    }
    write(path.join(stage, '.cfc-rebuild-stage.json'), { kind: 'cfc-content-rebuild', part: 'books', baseline });
    const run = script => spawnSync(process.execPath, [path.join(__dirname, '..', script)], {
      env: { ...process.env, CFC_STAGE_ROOT: stage }, encoding: 'utf8',
    });
    const build = run('build_book_packages_from_json.js');
    assert.equal(build.status, 0, build.stderr);
    const check = run('verify_cfc_rebuild.js');
    assert.equal(check.status, 0, check.stderr);
    write(path.join(stage, 'releases', 'books', 'sample', 'chapters', '1.json'), [
      { page: 1, line: 1, contentType: 'p', text: 'Changed after packaging.' },
    ]);
    assert.notEqual(run('verify_cfc_rebuild.js').status, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

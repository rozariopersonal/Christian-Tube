const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanFingerprint, matchesFingerprint } = require('../lib/scan_fingerprint');

test('scan fingerprints include every page and duplicate, independent of file order', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfc-scans-'));
  try {
    assert.throws(() => scanFingerprint(dir), /nonempty/);
    fs.writeFileSync(path.join(dir, 'p2.jpg'), 'same');
    fs.writeFileSync(path.join(dir, 'p1.jpg'), 'other');
    const original = scanFingerprint(dir);
    fs.renameSync(path.join(dir, 'p1.jpg'), path.join(dir, 'p9.jpg'));
    assert.ok(matchesFingerprint(scanFingerprint(dir), original));
    fs.writeFileSync(path.join(dir, 'p3.jpg'), 'same');
    assert.equal(matchesFingerprint(scanFingerprint(dir), original), false);
    fs.unlinkSync(path.join(dir, 'p3.jpg'));
    fs.writeFileSync(path.join(dir, 'p2.jpg'), 'changed');
    assert.equal(matchesFingerprint(scanFingerprint(dir), original), false);
    fs.mkdirSync(path.join(dir, 'nested'));
    assert.throws(() => scanFingerprint(dir), /nonempty/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

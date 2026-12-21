const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Match the complete set of original page images, including duplicate pages. */
function scanFingerprint(directory) {
  const files = fs.readdirSync(directory, { withFileTypes: true });
  if (!files.length || files.some(file => !file.isFile())) {
    throw new Error('Expected a nonempty directory of scan files');
  }
  const hashes = files.map(file => sha256(fs.readFileSync(path.join(directory, file.name)))).sort();
  return { count: hashes.length, sha256: sha256(hashes.join('\n')) };
}

function matchesFingerprint(actual, expected) {
  return actual.count === expected.count && actual.sha256 === expected.sha256;
}

module.exports = { scanFingerprint, matchesFingerprint };

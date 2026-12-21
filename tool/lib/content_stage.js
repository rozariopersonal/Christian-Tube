const fs = require('node:fs');
const path = require('node:path');

const MARKER = '.cfc-rebuild-stage.json';

function contains(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/** Restrict rebuild writes to an explicitly prepared directory outside the repository. */
function contentRoot(repository) {
  if (!process.env.CFC_STAGE_ROOT) return repository;
  const root = path.resolve(process.env.CFC_STAGE_ROOT);
  const repo = path.resolve(repository);
  if (contains(repo, root) || contains(root, repo)) throw new Error('Stage must be outside the repository');
  const marker = JSON.parse(fs.readFileSync(path.join(root, MARKER), 'utf8'));
  if (marker.kind !== 'cfc-content-rebuild') throw new Error('Invalid CFC stage marker');
  return root;
}

module.exports = { MARKER, contains, contentRoot };

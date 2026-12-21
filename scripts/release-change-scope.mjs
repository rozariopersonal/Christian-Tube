import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const workflowFiles = new Set([
  '.github/workflows/pr_validation.yml',
  '.github/workflows/e2e_smoke.yml',
  '.github/workflows/release.yml',
  'scripts/release-change-scope.mjs',
  'scripts/release-change-scope.test.mjs',
]);

export function releaseScope(paths) {
  if (paths.length === 0) return 'release';
  return paths.every((path) => path.startsWith('.maestro/') || workflowFiles.has(path))
    ? 'test-only' : 'release';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  console.log(releaseScope(paths));
}

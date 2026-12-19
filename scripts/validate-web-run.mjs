import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

export function validateWebRun(run, target) {
  if (run.status !== 'completed' || run.conclusion !== 'success' ||
      run.event !== 'push' ||
      !['release.yml', 'release-alpha.yml', 'web-build.yml'].some(name => run.path?.split('@')[0] === `.github/workflows/${name}`)) {
    throw new Error('Expected a successful push release run');
  }
  const allowed = target === 'alpha' ? run.head_branch === 'develop'
    : ['beta', 'prod'].includes(target) && (run.head_branch === 'main' || run.head_branch?.startsWith('hotfix/'));
  if (!allowed || !/^[a-f0-9]{40}$/.test(run.head_sha)) throw new Error('Release does not match target');
  return run.head_sha;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log('sha=' + validateWebRun(JSON.parse(readFileSync(process.argv[2], 'utf8')), process.argv[3]));
}

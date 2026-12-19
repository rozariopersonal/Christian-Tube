import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [channel, base = '', hotfixBase = ''] = process.argv.slice(2);
const source = process.env.RELEASE_SOURCE_REMOTE || 'origin';
const published = process.env.RELEASE_TAGS_REMOTE || 'https://github.com/rozariopersonal/Christian-Tube-Releases.git';
const reservation = process.env.RELEASE_RESERVATION_ID;
const commit = process.env.RELEASE_SOURCE_SHA;
const versionScript = fileURLToPath(new URL('./release-version.mjs', import.meta.url));

function run(command, args, input, allowFailure = false) {
  const result = spawnSync(command, args, { input, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) throw new Error(result.stderr || `${command} failed`);
  return result;
}

if (!['alpha', 'beta'].includes(channel) || !reservation || !commit || !/^[a-f0-9]{40,64}$/i.test(commit)) {
  throw new Error('A release channel, source commit and reservation ID are required');
}
if (!/^[a-zA-Z0-9_./-]+$/.test(reservation)) throw new Error('Invalid reservation ID');

for (let attempt = 1; attempt <= 10; attempt++) {
  const publishedRefs = run('git', ['ls-remote', '--refs', '--tags', published]).stdout;
  const sourceRefs = run('git', ['ls-remote', '--refs', '--tags', source]).stdout;
  const version = run(process.execPath, [versionScript, channel, base, hotfixBase], `${publishedRefs}\n${sourceRefs}`).stdout.trim();
  const tag = `v${version}`;
  // An annotated object identifies the owner even when two runs use the same commit.
  const tagObject = run('git', ['mktag'], [
    `object ${commit}`, 'type commit', `tag ${tag}`,
    `tagger github-actions[bot] <github-actions[bot]@users.noreply.github.com> ${Math.floor(Date.now() / 1000)} +0000`,
    '', `Release reservation ${reservation}`, '',
  ].join('\n')).stdout.trim();
  const push = run('git', ['push', source, `${tagObject}:refs/tags/${tag}`], undefined, true);
  if (push.status === 0) {
    console.log(version);
    process.exit(0);
  }
  const existing = run('git', ['ls-remote', '--refs', '--tags', source, `refs/tags/${tag}`]).stdout;
  if (!existing.trim()) throw new Error(push.stderr || `Could not reserve ${tag}`);
}
throw new Error('Could not reserve a release version after 10 attempts');

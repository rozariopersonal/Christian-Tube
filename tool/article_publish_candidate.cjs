// Only fresh, newly added article payloads qualify. Ignore generated indexes,
// content edits, audio, and historic imports. The check runs against git data,
// not unchecked workspace files.
const { execFileSync } = require('node:child_process');
const [repo, before, after] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
const today = Math.floor(Date.now() / 86_400_000) * 86_400_000;
const paths = git('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', before, after, '--', 'articles/').split('\0');
for (const path of paths) {
  const match = /^articles\/[a-z][a-z0-9-]*\/(\d{4}_\d{2}_\d{2})\.json$/.exec(path);
  if (!match) continue;
  const item = JSON.parse(git('show', `${after}:${path}`));
  if (item.id !== match[1] || item.date !== match[1].replaceAll('_', '-') ||
      typeof item.title !== 'string' || !item.title.trim() || !Array.isArray(item.lines) || !item.lines.length) continue;
  const time = Date.parse(item.date + 'T00:00:00Z');
  if (time >= today - 2 * 86_400_000 && time <= today &&
      new Date(time).toISOString().slice(0, 10) === item.date) {
    console.log(after);
    break;
  }
}

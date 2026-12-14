import fs from 'node:fs';
import path from 'node:path';

const VALID_BADGES = new Set(['new', 'critical_fix', 'fix', 'improved']);
const dir = path.resolve('releases/unreleased');

if (!fs.existsSync(dir)) {
  console.log('No releases/unreleased directory; skipping.');
  process.exit(0);
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
let hasError = false;

for (const file of files) {
  const fullPath = path.join(dir, file);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    console.error(`${file}: invalid JSON (${err.message})`);
    hasError = true;
    continue;
  }

  for (const field of ['id', 'badge', 'title', 'summary', 'detail']) {
    if (typeof data[field] !== 'string' || !data[field].trim()) {
      console.error(`${file}: missing or empty "${field}"`);
      hasError = true;
    }
  }
  if (!VALID_BADGES.has(data.badge)) {
    console.error(`${file}: invalid badge "${data.badge}"`);
    hasError = true;
  }
  if (data.action !== undefined) {
    if (
      typeof data.action !== 'object' ||
      typeof data.action.label !== 'string' ||
      typeof data.action.route !== 'string'
    ) {
      console.error(`${file}: invalid "action" object`);
      hasError = true;
    }
  }
}

if (hasError) process.exit(1);
console.log(`Validated ${files.length} unreleased What's New file(s).`);

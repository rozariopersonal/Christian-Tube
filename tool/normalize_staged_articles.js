const fs = require('node:fs');
const path = require('node:path');
const { decodeEntities } = require('./lib/article_body');
const stage = process.env.CFC_STAGE_ROOT;
if (!stage) throw new Error('An isolated stage is required');
const dir = path.join(stage, 'releases', 'articles');
let changedFiles = 0;
for (const lang of fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  for (const name of fs.readdirSync(path.join(dir, lang.name)).filter(file => /^\d{4}_\d{2}_\d{2}\.json$/.test(file))) {
    const file = path.join(dir, lang.name, name);
    const article = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    const decode = value => {
      const result = decodeEntities(value);
      if (result !== value) changed = true;
      return result;
    };
    article.title = decode(article.title);
    for (let i = 0; i < article.lines.length; i++) {
      const line = article.lines[i];
      if (typeof line === 'string') article.lines[i] = decode(line);
      else line.text = decode(line.text);
    }
    if (changed) {
      fs.writeFileSync(file, JSON.stringify(article, null, 2));
      changedFiles++;
    }
  }
}
console.log('Decoded HTML entities in ' + changedFiles + ' staged articles');
const fs = require('node:fs');
const path = require('node:path');

function patchBetaSource(source, infra) {
  const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
  const analytics = 'apps/backend/src/modules/analytics/analytics-rollup.service.ts';
  const tasks = 'apps/backend/src/modules/cloud-run-tasks/cloud-run-tasks.service.ts';
  const videos = 'apps/backend/src/modules/videos/videos.service.ts';
  const changes = [];
  const replace = (value, pattern, replacement) => {
    const matches = value.match(pattern);
    if (!matches || matches.length !== 1) throw new Error('Unexpected Beta source structure');
    return value.replace(pattern, replacement);
  };
  const weekly = read(infra, analytics).match(/  @Cron\('0 0 0 \* \* 1'[\s\S]*?\n  \}/);
  if (!weekly) throw new Error('Weekly analytics implementation missing');
  let a = read(source, analytics);
  a = replace(a, /  @Cron\(CronExpression\.EVERY_HOUR\)\r?\n  async handleHourlyRollup\(\): Promise<void> \{[\s\S]*?\r?\n  \}/,
    weekly[0].replace(/\r?\n/g, a.includes('\r\n') ? '\r\n' : '\n'));
  changes.push([analytics, a]);
  let t = read(source, tasks);
  t = replace(t, /import \{ EmbeddingService \} from '\.\.\/embedding\/embedding\.service';\r?\n/, '');
  t = replace(t, /this\.get\(AnalyticsRollupService\)\.handleHourlyRollup\(\)/, 'this.get(AnalyticsRollupService).handleWeeklyRollup()');
  t = replace(t, /case 'embedding':\r?\n\s+await this\.get\(EmbeddingService\)\.reconcilePendingEmbeddings\(\);/,
    "case 'embedding':\n          // Retired scheduler task.");
  t = replace(t, /case 'poll':\r?\n\s+await Promise\.all\(\[/,
    "case 'poll':\n          await Promise.all([\n            this.get(VideoPushService).drainVideoPushQueue(),");
  t = replace(t, /import \{ ConflictException, Controller, HttpCode, Injectable, NotFoundException, Param, Post \}/,
    'import { Body, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Param, Post }');
  t = replace(t, /import \{ SyncService \} from '\.\.\/sync\/sync\.service';/,
    "import { SyncService } from '../sync/sync.service';\nimport { dispatchStagingTick } from './staging-task-clock';");
  t = replace(t, /async run\(task: string\): Promise<void>/, 'async run(task: string, body?: unknown): Promise<void>');
  t = replace(t, /switch \(task\) \{/, "switch (task) {\n        case 'tick':\n          await dispatchStagingTick(body);\n          break;");
  t = replace(t, /async run\(@Param\('task'\) task: string\): Promise<\{ completed: true \}>/,
    "async run(@Param('task') task: string, @Body() body?: unknown): Promise<{ completed: true }>");
  t = replace(t, /await this\.tasks\.run\(task\);/, 'await this.tasks.run(task, body);');
  changes.push([tasks, t]);
  let v = read(source, videos);
  const eol = v.includes('\r\n') ? '\r\n' : '\n';
  v = replace(v, /    \/\/ V2 installs search indexes and the trigger through Prisma migrations\.\r?\n/,
    ['    // Staging and V2 install search indexes through verified migrations.',
     '    if (process.env.STAGING_SCHEMA_READY === "true" &&',
     '        (process.env.STAGING_CHANNEL === "alpha" || process.env.STAGING_CHANNEL === "beta")) return;',
     ''].join(eol));
  changes.push([videos, v]);
  const webhook = 'apps/backend/src/modules/sync/sync.controller.ts';
  let w = read(source, webhook);
  const wi = read(infra, webhook);
  const staging = wi.match(/    \/\/ Cloud Run can suspend CPU after a response[\s\S]*?\n      return res\.status\(204\)\.send\(\);\r?\n    \}/);
  if (!staging) throw new Error('Staging WebSub handler missing');
  w = replace(w, /    this\.logger\.log\('Incoming Google WebSub real-time video push notification received\.'\);/,
    staging[0].replace(/\r?\n/g, w.includes('\r\n') ? '\r\n' : '\n') + '\n\n    this.logger.log(\'Incoming Google WebSub real-time video push notification received.\');');
  changes.push([webhook, w]);
  for (const [file, value] of changes) fs.writeFileSync(path.join(source, file), value);
}
module.exports = { patchBetaSource };
if (require.main === module) patchBetaSource(process.argv[2], process.argv[3]);

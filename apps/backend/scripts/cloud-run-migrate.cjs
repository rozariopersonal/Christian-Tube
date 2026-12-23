const { spawnSync } = require('node:child_process');
const { validateMigrationUrls } = require('../../../deployment/prod-v2/validate-migration-url.cjs');

function migrate(env, execute) {
  validateMigrationUrls(env.DATABASE_URL, env.DIRECT_URL, env.PROD_V2_DATABASE_USER);
  const mode = env.CLOUD_RUN_MIGRATION_CHECK_ONLY === 'true' ? 'status' : 'deploy';
  return execute(['migrate', mode, '--schema=prisma/schema.prisma'], { ...env, DATABASE_URL: env.DIRECT_URL });
}

module.exports = { migrate };
if (require.main === module) {
  const { applyCloudRunConfig } = require('../dist/cloud-run-bootstrap.js');
  applyCloudRunConfig(process.env.PROD_V2_ENV_JSON, process.env);
  const cli = require.resolve('prisma/build/index.js');
  const result = migrate(process.env, (args, env) => spawnSync(process.execPath, [cli, ...args], {
    env, stdio: 'inherit',
  }));
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

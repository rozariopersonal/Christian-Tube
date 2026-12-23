const { spawnSync } = require('node:child_process');
const { applyStagingConfig } = require('../dist/staging-cloud-run-bootstrap.js');

if (require.main === module) {
  applyStagingConfig(process.env.STAGING_ENV_JSON, process.env);
  const mode = process.env.STAGING_MIGRATION_MODE === 'deploy' ? 'deploy' : 'status';
  const result = spawnSync(process.execPath, [
    require.resolve('prisma/build/index.js'), 'migrate', mode, '--schema=prisma/schema.prisma',
  ], { env: { ...process.env, DATABASE_URL: process.env.DIRECT_URL }, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

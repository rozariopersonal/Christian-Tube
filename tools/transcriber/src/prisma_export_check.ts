import { createDbPool } from './db.js';
import { checkExports, localPipelineUrl, prismaDestinationUrl } from './prisma_export.js';

async function main(): Promise<void> {
  const localUrl = process.env.TRANSCRIBER_LOCAL_DATABASE_URL || '';
  const targetUrl = process.env.PRODUCTION_V2_DATABASE_URL || '';
  if (!localPipelineUrl(localUrl) || !prismaDestinationUrl(targetUrl, process.env.PROD_V2_DATABASE_USER || '')) {
    throw new Error('An approved local pipeline database and Prisma destination are required.');
  }
  const local = createDbPool(localUrl);
  const target = createDbPool(targetUrl);
  try { console.log(JSON.stringify(await checkExports(local, target))); }
  finally { await Promise.all([local.end(), target.end()]); }
}

main().catch(error => {
  console.error('[Prisma export check] Failed.', error instanceof Error ? error.message : '');
  process.exitCode = 1;
});

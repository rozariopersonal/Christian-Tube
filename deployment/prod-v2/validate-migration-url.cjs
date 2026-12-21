function validateMigrationUrls(databaseUrl, directUrl) {
  let pooled;
  let direct;
  try {
    pooled = new URL(databaseUrl);
    direct = new URL(directUrl);
  } catch {
    throw new Error('Both database URLs must be valid PostgreSQL URLs');
  }
  const isPostgres = (url) => ['postgres:', 'postgresql:'].includes(url.protocol);
  if (!isPostgres(pooled) || !isPostgres(direct)) {
    throw new Error('Both database URLs must be valid PostgreSQL URLs');
  }
  if (/-pooler\./i.test(direct.hostname)) {
    throw new Error('DIRECT_URL must bypass the Neon pooler');
  }
  const databaseHost = pooled.hostname.replace(/-pooler(?=\.)/i, '');
  const schema = (url) => url.searchParams.get('schema') || 'public';
  if (databaseHost !== direct.hostname || (pooled.port || '5432') !== (direct.port || '5432') ||
      !pooled.pathname || pooled.pathname === '/' || pooled.pathname !== direct.pathname ||
      schema(pooled) !== schema(direct)) {
    throw new Error('DIRECT_URL must target the same database and schema as DATABASE_URL');
  }
}

module.exports = { validateMigrationUrls };

if (require.main === module) {
  try {
    validateMigrationUrls(process.env.DATABASE_URL, process.env.DIRECT_URL);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

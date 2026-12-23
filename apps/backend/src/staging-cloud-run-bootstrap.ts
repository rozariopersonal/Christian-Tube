export function applyStagingConfig(raw: string | undefined, env: NodeJS.ProcessEnv): void {
  const channel = env.STAGING_CHANNEL;
  if (channel !== 'alpha' && channel !== 'beta') throw new Error('Invalid staging channel');
  let config: unknown;
  try {
    config = JSON.parse(raw || '');
  } catch {
    throw new Error('Staging configuration is missing or invalid');
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Staging configuration must be an object');
  }
  const entries = Object.entries(config);
  if (entries.some(([key, value]) => !/^[A-Z][A-Z0-9_]*$/.test(key) || typeof value !== 'string')) {
    throw new Error('Staging configuration contains an invalid entry');
  }
  const values = config as Record<string, string>;
  if (!values.DATABASE_URL || !values.DIRECT_URL || !(values.AUTH_JWT_KEYS || values.AUTH_JWT_SECRET) ||
      values.PRODUCTION_GENERATION === 'v2') {
    throw new Error('Staging configuration is incomplete or points to production');
  }
  const hosts = [values.DATABASE_URL, values.DIRECT_URL].map(url => new URL(url).hostname);
  const expected = env.STAGING_DATABASE_HOST;
  if (!expected || hosts[0].replace('-pooler.', '.') !== expected ||
      hosts[1].replace('-pooler.', '.') !== expected) {
    throw new Error('Staging database does not match the configured host');
  }
  for (const [key, value] of entries) {
    if (key !== 'STAGING_ENV_JSON' && env[key] === undefined) env[key] = value as string;
  }
  delete env.STAGING_ENV_JSON;
}

if (require.main === module) {
  applyStagingConfig(process.env.STAGING_ENV_JSON, process.env);
  require('./main');
}

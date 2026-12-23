const required = ['DATABASE_URL', 'DIRECT_URL', 'AUTH_JWT_KEYS', 'WEB_SUB_V2_SECRET'];

export function applyCloudRunConfig(raw: string | undefined, env: NodeJS.ProcessEnv): void {
  if (!raw) throw new Error('Cloud Run production configuration is missing');
  let config: unknown;
  try {
    config = JSON.parse(raw);
  } catch {
    throw new Error('Cloud Run production configuration is invalid');
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Cloud Run production configuration must be an object');
  }
  for (const [key, value] of Object.entries(config)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || typeof value !== 'string') {
      throw new Error('Cloud Run production configuration contains an invalid entry');
    }
    if (key !== 'PROD_V2_ENV_JSON' && env[key] === undefined) env[key] = value;
  }
  delete env.PROD_V2_ENV_JSON;
  if (required.some((key) => !env[key])) throw new Error('Cloud Run production configuration is incomplete');
  if (env.PRODUCTION_GENERATION !== 'v2' || env.PROD_V2_MIGRATIONS_READY !== 'true') {
    throw new Error('Cloud Run requires the approved production V2 schema');
  }
}

if (require.main === module) {
  applyCloudRunConfig(process.env.PROD_V2_ENV_JSON, process.env);
  require('./main');
}

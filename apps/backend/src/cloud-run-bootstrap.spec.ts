import { applyCloudRunConfig } from './cloud-run-bootstrap';

describe('Cloud Run production configuration', () => {
  const config = {
    DATABASE_URL: 'postgres://example/db', DIRECT_URL: 'postgres://example/db',
    AUTH_JWT_KEYS: 'test', WEB_SUB_V2_SECRET: 'test', PRODUCTION_GENERATION: 'v2',
    PROD_V2_MIGRATIONS_READY: 'true', API_BASE_URL: 'https://old.example',
  };

  it('loads the secret bundle while preserving deployment overrides', () => {
    const env = { API_BASE_URL: 'https://new.run.app', PROD_V2_ENV_JSON: 'hidden' };
    applyCloudRunConfig(JSON.stringify(config), env);
    expect(env).toMatchObject({ DATABASE_URL: config.DATABASE_URL, API_BASE_URL: 'https://new.run.app' });
    expect(env).not.toHaveProperty('PROD_V2_ENV_JSON');
  });

  it.each([undefined, 'invalid', 'null', '[]', '{"bad":"value"}', '{"KEY":1}'])(
    'rejects invalid configuration %s', (raw) => {
      expect(() => applyCloudRunConfig(raw, {})).toThrow();
    },
  );

  it('requires production V2 and an approved schema', () => {
    expect(() => applyCloudRunConfig(JSON.stringify({ ...config, PRODUCTION_GENERATION: 'v1' }), {})).toThrow();
    expect(() => applyCloudRunConfig(JSON.stringify({ ...config, PROD_V2_MIGRATIONS_READY: 'false' }), {})).toThrow();
  });
});

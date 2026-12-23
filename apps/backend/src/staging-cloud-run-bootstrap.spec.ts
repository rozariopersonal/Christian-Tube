import { applyStagingConfig } from './staging-cloud-run-bootstrap';

describe('staging Cloud Run configuration', () => {
  const config = {
    DATABASE_URL: 'postgresql://user:password@ep-alpha-pooler.example.test/db',
    DIRECT_URL: 'postgresql://user:password@ep-alpha.example.test/db',
    AUTH_JWT_SECRET: 'test-only',
  };
  const base = () => ({
    STAGING_CHANNEL: 'alpha', STAGING_DATABASE_HOST: 'ep-alpha.example.test',
    PORT: '3000', STAGING_ENV_JSON: 'hidden',
  });

  it('loads isolated settings while preserving Cloud Run overrides', () => {
    const env = base() as NodeJS.ProcessEnv;
    applyStagingConfig(JSON.stringify({ ...config, PORT: '10000' }), env);
    expect(env.DATABASE_URL).toBe(config.DATABASE_URL);
    expect(env.PORT).toBe('3000');
    expect(env.STAGING_ENV_JSON).toBeUndefined();
  });

  it('rejects production, mismatched databases, and invalid configuration', () => {
    expect(() => applyStagingConfig(JSON.stringify({ ...config, PRODUCTION_GENERATION: 'v2' }), base()))
      .toThrow();
    expect(() => applyStagingConfig(JSON.stringify(config), { ...base(), STAGING_DATABASE_HOST: 'other' }))
      .toThrow();
    expect(() => applyStagingConfig('{}', base())).toThrow();
    expect(() => applyStagingConfig('bad', base())).toThrow();
    expect(() => applyStagingConfig(JSON.stringify(config), { ...base(), STAGING_CHANNEL: 'prod' })).toThrow();
  });
});

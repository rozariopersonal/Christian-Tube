import { ENVIRONMENT_STORAGE_KEY, readEnvironment, resolveApiBaseUrl } from './app-config';

describe('readEnvironment', () => {
  it('restores a valid selection for every deployment', () => {
    const storage = { getItem: vi.fn().mockReturnValue('beta') };
    for (const environment of ['alpha', 'beta', 'prod'] as const) {
      expect(readEnvironment({ environment }, storage)).toBe('beta');
    }
    expect(storage.getItem).toHaveBeenCalledWith(ENVIRONMENT_STORAGE_KEY);
  });

  it('falls back for invalid or unavailable storage', () => {
    const config = { environment: 'alpha' } as const;
    expect(readEnvironment(config, { getItem: () => 'invalid' })).toBe('alpha');
    expect(readEnvironment(config, { getItem: () => { throw new Error('Storage unavailable'); } })).toBe('alpha');
  });

  it('uses the selected backend and preserves deployment overrides', () => {
    const config = {
      environment: 'prod',
      apiBaseUrl: 'https://production.example',
      apiBaseUrls: { beta: 'https://beta.example' },
    } as const;
    expect(resolveApiBaseUrl(config, 'prod', false)).toBe('https://production.example');
    expect(resolveApiBaseUrl(config, 'beta', false)).toBe('https://beta.example');
    expect(resolveApiBaseUrl(config, 'alpha', false)).toBe('https://ct-alpha-api-duvmfihbna-uw.a.run.app');
    expect(resolveApiBaseUrl(undefined, 'prod', true)).toBe('http://127.0.0.1:3000');
    expect(resolveApiBaseUrl(undefined, 'beta', true)).toBe('https://ct-beta-api-duvmfihbna-uw.a.run.app');
  });
});

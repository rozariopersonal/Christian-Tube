import { ENVIRONMENT_STORAGE_KEY, readEnvironment } from './app-config';

describe('readEnvironment', () => {
  it('restores a valid selection for Alpha builds', () => {
    const storage = { getItem: vi.fn().mockReturnValue('beta') };
    expect(readEnvironment({ environment: 'alpha', environmentSwitching: true }, storage)).toBe('beta');
    expect(storage.getItem).toHaveBeenCalledWith(ENVIRONMENT_STORAGE_KEY);
  });

  it('falls back for invalid or unavailable storage', () => {
    const config = { environment: 'alpha', environmentSwitching: true } as const;
    expect(readEnvironment(config, { getItem: () => 'invalid' })).toBe('alpha');
    expect(readEnvironment(config, { getItem: () => { throw new Error('Storage unavailable'); } })).toBe('alpha');
  });

  it('ignores stored selections when switching is disabled', () => {
    const storage = { getItem: vi.fn().mockReturnValue('beta') };
    expect(readEnvironment({ environment: 'prod' }, storage)).toBe('prod');
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(readEnvironment(undefined, storage)).toBe('prod');
  });
});

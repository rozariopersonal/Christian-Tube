import { AudioCatalogCache } from './audio-catalog-cache';

describe('AudioCatalogCache', () => {
  it('shares loads, reuses values, and refreshes when the version changes', async () => {
    const cache = new AudioCatalogCache<string[]>();
    let finish!: (value: string[]) => void;
    const load = jest.fn(() => new Promise<string[]>((resolve) => { finish = resolve; }));
    const first = cache.get('1', load);
    const second = cache.get('1', load);
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);
    finish(['old']);
    await expect(first).resolves.toEqual(['old']);
    await expect(second).resolves.toEqual(['old']);
    await expect(cache.get('1', load)).resolves.toEqual(['old']);
    const next = jest.fn().mockResolvedValue(['new']);
    await expect(cache.get('2', next)).resolves.toEqual(['new']);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('expires values and bypasses local storage when the version is unavailable', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(100);
    const cache = new AudioCatalogCache<number>(10);
    const load = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3).mockResolvedValueOnce(4);
    try {
      await expect(cache.get('1', load)).resolves.toBe(1);
      clock.mockReturnValue(110);
      await expect(cache.get('1', load)).resolves.toBe(2);
      await expect(cache.get(undefined, load)).resolves.toBe(3);
      await expect(cache.get('1', load)).resolves.toBe(4);
    } finally {
      clock.mockRestore();
    }
  });

  it('does not retain failed or superseded loads', async () => {
    const cache = new AudioCatalogCache<string>();
    const failure = new Error('unavailable');
    await expect(cache.get('1', async () => { throw failure; })).rejects.toBe(failure);
    let finish!: (value: string) => void;
    const old = cache.get('1', () => new Promise<string>((resolve) => { finish = resolve; }));
    await Promise.resolve();
    await expect(cache.get('2', async () => 'new')).resolves.toBe('new');
    finish('old');
    await expect(old).resolves.toBe('old');
    const unexpected = jest.fn(async () => 'unexpected');
    await expect(cache.get('2', unexpected)).resolves.toBe('new');
    expect(unexpected).not.toHaveBeenCalled();
  });
});

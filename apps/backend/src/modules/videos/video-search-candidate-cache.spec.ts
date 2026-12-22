import { VideoSearchCandidateCache } from './video-search-candidate-cache';

describe('VideoSearchCandidateCache', () => {
  const candidates = { ids: ['v1'], degraded: false };

  it('coalesces concurrent loads and separates namespace versions', async () => {
    const cache = new VideoSearchCandidateCache();
    let resolve: (value: typeof candidates) => void;
    const load = jest.fn(() => new Promise<typeof candidates>((done) => { resolve = done; }));
    const first = cache.getOrLoad('1', 'query', load);
    const second = cache.getOrLoad('1', 'query', load);
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);
    resolve(candidates);
    await expect(Promise.all([first, second])).resolves.toEqual([candidates, candidates]);
    await expect(cache.getOrLoad('1', 'query', load)).resolves.toEqual(candidates);
    const newLoad = jest.fn().mockResolvedValue({ ids: ['v2'], degraded: false });
    await expect(cache.getOrLoad('2', 'query', newLoad)).resolves.toEqual({ ids: ['v2'], degraded: false });
    expect(newLoad).toHaveBeenCalledTimes(1);
  });

  it('expires entries and evicts the least recently used key', async () => {
    let time = 0;
    const cache = new VideoSearchCandidateCache(10, 2, () => time);
    const load = jest.fn().mockResolvedValue(candidates);
    await cache.getOrLoad('0', 'a', load);
    await cache.getOrLoad('0', 'b', load);
    await cache.getOrLoad('0', 'a', load);
    await cache.getOrLoad('0', 'c', load);
    await cache.getOrLoad('0', 'b', load);
    expect(load).toHaveBeenCalledTimes(4);
    time = 10;
    await cache.getOrLoad('0', 'b', load);
    expect(load).toHaveBeenCalledTimes(5);
  });

  it('retries failures and never stores degraded results', async () => {
    const cache = new VideoSearchCandidateCache();
    const load = jest.fn().mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce({ ids: [], degraded: true }).mockResolvedValue(candidates);
    await expect(cache.getOrLoad('0', 'a', load)).rejects.toThrow('unavailable');
    await expect(cache.getOrLoad('0', 'a', load)).resolves.toEqual({ ids: [], degraded: true });
    await expect(cache.getOrLoad('0', 'a', load)).resolves.toEqual(candidates);
    await expect(cache.getOrLoad('0', 'a', load)).resolves.toEqual(candidates);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('can disable local storage while still coalescing loads', async () => {
    const cache = new VideoSearchCandidateCache(0, 0);
    const load = jest.fn().mockResolvedValue(candidates);
    await Promise.all([cache.getOrLoad('0', 'a', load), cache.getOrLoad('0', 'a', load)]);
    await cache.getOrLoad('0', 'a', load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

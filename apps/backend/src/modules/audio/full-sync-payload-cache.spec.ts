import { gunzipSync } from 'node:zlib';
import { FullSyncPayloadCache } from './full-sync-payload-cache';

describe('FullSyncPayloadCache', () => {
  it('shares loads, retains compressed JSON by version, and refreshes after invalidation', async () => {
    const cache = new FullSyncPayloadCache();
    const load = jest.fn().mockResolvedValue([{ id: 'series' }]);
    const [a, b] = await Promise.all([cache.get('1', load), cache.get('1', load)]);
    expect(a).toBe(b);
    expect(JSON.parse(gunzipSync(a).toString())).toEqual({ data: [{ id: 'series' }] });
    expect(await cache.get('1', load)).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
    await cache.get('2', load);
    cache.clear();
    await cache.get('2', load);
    expect(load).toHaveBeenCalledTimes(3);
    expect(await cache.decode(a)).toEqual(gunzipSync(a));
  });

  it('expires entries and does not retain results without a cache version', async () => {
    const cache = new FullSyncPayloadCache();
    const load = jest.fn().mockResolvedValue([]);
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      await cache.get('1', load);
      now.mockReturnValue(3_602_000);
      await cache.get('1', load);
      await cache.get(undefined, load);
      await cache.get(undefined, load);
      expect(load).toHaveBeenCalledTimes(4);
    } finally { now.mockRestore(); }
  });

  it('recovers from errors and prevents an older load replacing a newer version', async () => {
    const cache = new FullSyncPayloadCache();
    await expect(cache.get('1', async () => { throw Error('failed'); })).rejects.toThrow('failed');
    let resolve!: (value: unknown) => void;
    const old = cache.get('1', () => new Promise(r => { resolve = r; }));
    const current = await cache.get('2', async () => ['new']);
    resolve(['old']);
    await old;
    const load = jest.fn().mockResolvedValue([]);
    expect(await cache.get('2', load)).toBe(current);
    expect(load).not.toHaveBeenCalled();
  });
});

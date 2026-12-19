import { IndexedDbCacheService } from './indexed-db-cache.service';

describe('IndexedDbCacheService close', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('handles browsers without IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const cache = new IndexedDbCacheService();
    expect(await cache.get('key', 'revision')).toBeNull();
    await cache.close();
  });

  it('closes an open database before clearing browser storage', async () => {
    const close = vi.fn();
    const request = { result: { close }, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', {
      open: () => {
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    });
    const cache = new IndexedDbCacheService();
    await cache.clear();
    await cache.close();
    expect(close).toHaveBeenCalledOnce();
  });
});

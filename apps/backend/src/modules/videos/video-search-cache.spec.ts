import { VideosService } from './videos.service';

function setup() {
  let version: string | undefined = '0';
  let degraded = false;
  const tx = {
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
    $queryRawUnsafe: jest.fn().mockResolvedValue([{ id: 'v1' }]),
  };
  const db = {
    $transaction: jest.fn((fn) => fn(tx)),
    $queryRawUnsafe: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'v1', title: 'Title', channel: null, group: null }]),
    video: { findMany: jest.fn().mockResolvedValue([{ id: 'v1', title: 'Fallback' }]) },
    channel: { findMany: jest.fn().mockResolvedValue([]) },
    videoGroup: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const cache = {
    getLocalCacheVersion: jest.fn(async () => version),
    getOrSet: jest.fn(async (_ns, _key, _ttl, load) => load()),
  };
  const vector = {
    isEnabled: () => true,
    query: jest.fn(async () => ({ ids: ['v1'], degraded })),
  };
  const service = new VideosService(db as any, {} as any, {} as any, cache as any, undefined, vector as any);
  return { service, db, cache, vector, setVersion: (v: string | undefined) => { version = v; },
    setDegraded: (v: boolean) => { degraded = v; } };
}

describe('Video search cache integration', () => {
  it('reuses candidates while reading current video details on every request', async () => {
    const { service, db, cache, vector, setVersion } = setup();
    const first = await service.findAll({ search: 'faith' });
    db.$queryRaw.mockResolvedValueOnce([{ id: 'v1', title: 'New title', channel: null, group: null }]);
    const second = await service.findAll({ search: 'faith' });
    expect(first[0].title).toBe('Title');
    expect(second[0].title).toBe('New title');
    expect(cache.getOrSet).toHaveBeenCalledTimes(1);
    expect(vector.query).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    setVersion('1');
    await service.findAll({ search: 'faith' });
    expect(vector.query).toHaveBeenCalledTimes(2);
  });

  it('bypasses local caching when the namespace version is unavailable', async () => {
    const { service, cache, setVersion } = setup();
    setVersion(undefined);
    await service.findAll({ search: 'faith' });
    await service.findAll({ search: 'faith' });
    expect(cache.getOrSet).toHaveBeenCalledTimes(2);
  });

  it('retries degraded vector searches and falls back to Prisma if hydration fails', async () => {
    const { service, db, vector, setDegraded } = setup();
    const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => {});
    setDegraded(true);
    db.$queryRaw.mockRejectedValueOnce(new Error('unavailable'));
    const first = await service.findAll({ search: 'faith' });
    expect(first[0].title).toBe('Fallback');
    expect(db.video.findMany).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    await service.findAll({ search: 'faith' });
    expect(vector.query).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

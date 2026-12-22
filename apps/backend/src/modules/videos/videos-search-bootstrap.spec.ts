import { VideosService } from './videos.service';

describe('video search schema initialization', () => {
  const oldGeneration = process.env.PRODUCTION_GENERATION;
  const oldReady = process.env.PROD_V2_MIGRATIONS_READY;
  const oldNode = process.env.NODE_ENV;
  afterEach(() => {
    if (oldGeneration === undefined) delete process.env.PRODUCTION_GENERATION;
    else process.env.PRODUCTION_GENERATION = oldGeneration;
    if (oldReady === undefined) delete process.env.PROD_V2_MIGRATIONS_READY;
    else process.env.PROD_V2_MIGRATIONS_READY = oldReady;
    if (oldNode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNode;
    jest.useRealTimers();
  });

  it('uses the migration-managed schema on V2 without scheduling DDL', async () => {
    jest.useFakeTimers();
    process.env.NODE_ENV = 'production';
    process.env.PRODUCTION_GENERATION = 'v2';
    process.env.PROD_V2_MIGRATIONS_READY = 'true';
    const service = new VideosService({} as any, {} as any, {} as any);
    const bootstrap = jest.spyOn(service as any, 'ensureSearchVectorTriggerAndBackfill');
    await service.onModuleInit();
    jest.runAllTimers();
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it('retains the legacy bootstrap when migrations are not managed', async () => {
    jest.useFakeTimers();
    process.env.NODE_ENV = 'production';
    process.env.PRODUCTION_GENERATION = 'v1';
    const service = new VideosService({} as any, {} as any, {} as any);
    const bootstrap = jest.spyOn(service as any, 'ensureSearchVectorTriggerAndBackfill').mockResolvedValue(undefined);
    await service.onModuleInit();
    jest.runAllTimers();
    expect(bootstrap).toHaveBeenCalledTimes(1);
  });
});

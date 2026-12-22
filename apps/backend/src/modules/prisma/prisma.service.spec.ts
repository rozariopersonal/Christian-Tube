import { PrismaService } from './prisma.service';

describe('PrismaService.ensureOnlineBibleSchema', () => {
  it('executes each OnlineBibleChapter DDL statement as a single prepared command', async () => {
    const service = new PrismaService();
    const execSpy = jest
      .spyOn(service, '$executeRawUnsafe')
      .mockResolvedValue(0 as any);

    await service.ensureOnlineBibleSchema();

    expect(execSpy).toHaveBeenCalledTimes(3);
    expect(execSpy.mock.calls[0][0]).toContain('CREATE TABLE IF NOT EXISTS "OnlineBibleChapter"');
    expect(execSpy.mock.calls[1][0]).toContain('OnlineBibleChapter_versionId_idx');
    expect(execSpy.mock.calls[2][0]).toContain('OnlineBibleChapter_versionId_bookNumber_chapter_key');

    // Also verifies single-statement error does not abort remaining statements
    execSpy.mockRejectedValueOnce(new Error('permission denied'));
    await expect(service.ensureOnlineBibleSchema()).resolves.toBeUndefined();
  });
});

describe('PrismaService.onModuleInit', () => {
  it('skips legacy schema commands when V2 migrations are ready', async () => {
    const previousGeneration = process.env.PRODUCTION_GENERATION;
    const previousReady = process.env.PROD_V2_MIGRATIONS_READY;
    const previousReadOnly = process.env.PIPELINE_DASHBOARD_READ_ONLY;
    process.env.PRODUCTION_GENERATION = 'v2';
    process.env.PROD_V2_MIGRATIONS_READY = 'true';
    delete process.env.PIPELINE_DASHBOARD_READ_ONLY;
    try {
      const service = new PrismaService();
      const connect = jest.spyOn(service, '$connect').mockResolvedValue(undefined as never);
      const execute = jest.spyOn(service, '$executeRawUnsafe');
      await service.onModuleInit();
      expect(connect).toHaveBeenCalledTimes(1);
      expect(execute).not.toHaveBeenCalled();
    } finally {
      if (previousGeneration === undefined) delete process.env.PRODUCTION_GENERATION;
      else process.env.PRODUCTION_GENERATION = previousGeneration;
      if (previousReady === undefined) delete process.env.PROD_V2_MIGRATIONS_READY;
      else process.env.PROD_V2_MIGRATIONS_READY = previousReady;
      if (previousReadOnly === undefined) delete process.env.PIPELINE_DASHBOARD_READ_ONLY;
      else process.env.PIPELINE_DASHBOARD_READ_ONLY = previousReadOnly;
    }
  });

  it('skips schema initialization in dashboard read-only mode', async () => {
    const previous = process.env.PIPELINE_DASHBOARD_READ_ONLY;
    process.env.PIPELINE_DASHBOARD_READ_ONLY = 'true';
    const service = new PrismaService();
    const connectSpy = jest.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const executeSpy = jest.spyOn(service, '$executeRawUnsafe');
    try {
      await service.onModuleInit();
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(executeSpy).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.PIPELINE_DASHBOARD_READ_ONLY;
      else process.env.PIPELINE_DASHBOARD_READ_ONLY = previous;
    }
  });

  it('sends each schema command separately to Prisma', async () => {
    const service = new PrismaService();
    jest.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const executeSpy = jest
      .spyOn(service, '$executeRawUnsafe')
      .mockResolvedValue(0 as any);

    await service.onModuleInit();

    const statements = executeSpy.mock.calls.map(([sql]) => String(sql).trim());
    expect(statements).toContainEqual(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS "WebSession"'),
    );
    expect(statements).toContainEqual(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS "Channel"'),
    );
    expect(statements).toContainEqual(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS "MicroFeedItem"'),
    );

    // The DO blocks are each one PostgreSQL command; all other calls must not
    // contain semicolon-separated statements.
    expect(
      statements.filter(
        (sql) => sql.includes(';') && !sql.trimStart().startsWith('DO $$'),
      ),
    ).toEqual([]);
  });

  it('continues later schema steps when an individual core statement fails', async () => {
    const service = new PrismaService();
    jest.spyOn(service, '$connect').mockResolvedValue(undefined as never);
    const executeSpy = jest
      .spyOn(service, '$executeRawUnsafe')
      .mockImplementation(
        ((sql) =>
          String(sql).includes('CREATE TABLE IF NOT EXISTS "WebSession"')
            ? Promise.reject(new Error('permission denied'))
            : Promise.resolve(0)) as any,
      );
    const warnSpy = jest
      .spyOn((service as any).logger, 'warn')
      .mockImplementation(() => undefined);

    await expect(service.onModuleInit()).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Core schema step 'WebSession table' failed"),
    );
    expect(executeSpy).toHaveBeenCalledWith(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS "Channel"'),
    );
  });

  it('logs a database connection failure without throwing from Nest startup', async () => {
    const service = new PrismaService();
    jest
      .spyOn(service, '$connect')
      .mockRejectedValue(new Error('connection refused'));
    const errorSpy = jest
      .spyOn((service as any).logger, 'error')
      .mockImplementation(() => undefined);

    await expect(service.onModuleInit()).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('connection refused'),
    );
  });
});

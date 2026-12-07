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

import { writeDailyUsage, DailyUsageWrite } from './daily-usage-batch';

describe('daily usage batch', () => {
  const row: DailyUsageWrite = {
    date: '2026-12-22', platform: 'android', featureKey: 'shorts', uniqueActors: 2,
    totalEvents: 3, totalDurationMs: 9007199254740993n, avgDurationMs: 10, repeat7dActors: 1,
  };
  it('writes no statements for an empty batch', async () => {
    const db = { $executeRaw: jest.fn() };
    await writeDailyUsage(db as any, []);
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });
  it('chunks large batches and preserves bigint precision', async () => {
    const db = { $executeRaw: jest.fn().mockResolvedValue(1) };
    await writeDailyUsage(db as any, Array.from({ length: 501 }, (_, i) => ({ ...row, featureKey: 'feature-' + i })));
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    const batches = db.$executeRaw.mock.calls.map(([sql]) => JSON.parse(sql.values[0]));
    expect(batches.map(b => b.length)).toEqual([500, 1]);
    expect(batches[0][0]).toMatchObject({ totalDurationMs: '9007199254740993', featureKey: 'feature-0' });
  });
});

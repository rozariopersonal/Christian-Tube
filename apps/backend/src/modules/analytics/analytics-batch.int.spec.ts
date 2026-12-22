import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsService } from './analytics.service';
import { featureSummaryBatch } from './analytics-summary-batch';
import { writeDailyUsage } from './daily-usage-batch';

describe('Analytics ingestion batches (PostgreSQL)', () => {
  const db = new PrismaService();
  const service = new AnalyticsService(db);
  const deviceId = 'ct-analytics-' + randomUUID();
  const actorId = 'd:' + deviceId;
  const historyActor = actorId + '-history';
  const usageDate = 'ct-test-' + randomUUID();

  beforeAll(async () => { await db.$connect(); });
  afterAll(async () => {
    await db.featureUsageDaily.deleteMany({ where: { date: usageDate } });
    const actors = [actorId, historyActor];
    await db.discoveryNudgeEvent.deleteMany({ where: { actorId: { in: actors } } });
    await db.userFeatureSummary.deleteMany({ where: { actorId: { in: actors } } });
    await db.analyticsEvent.deleteMany({ where: { actorId: { in: actors } } });
    await db.$disconnect();
  });

  it('updates summaries and converts only matching open nudges', async () => {
    await db.discoveryNudgeEvent.createMany({ data: ['shorts', 'bible_reader', 'setting:themeMode', 'other'].map(featureKey => ({
      nudgeId: randomUUID(), actorId, deviceId, platform: 'android', featureKey,
      triggerReason: 'test', cohort: 'test', status: featureKey === 'bible_reader' ? 'dismissed' : 'shown',
    })) });
    await service.ingestBatch({ deviceId, platform: 'android', events: [
      { eventType: 'screen_view', featureKey: 'shorts', durationMs: 2000 },
      { eventType: 'feature_action', featureKey: 'shorts', durationMs: 1000 },
      { eventType: 'screen_view', featureKey: 'bible_reader', durationMs: 500 },
      { eventType: 'setting_change', featureKey: 'settings', settingKey: 'themeMode', settingValue: 'dark' },
    ] });
    await service.ingestBatch({ deviceId, platform: 'android', events: [
      { eventType: 'screen_view', featureKey: 'shorts', durationMs: 100 },
    ] });
    const summaries = await db.userFeatureSummary.findMany({ where: { actorId } });
    expect(summaries).toHaveLength(2);
    expect(summaries.find(s => s.featureKey === 'shorts')).toMatchObject({
      totalEvents: 3, totalDurationMs: 3100n, activeDaysCount: 1,
    });
    const nudges = await db.discoveryNudgeEvent.findMany({ where: { actorId } });
    expect(Object.fromEntries(nudges.map(n => [n.featureKey, n.status]))).toEqual({
      shorts: 'converted', bible_reader: 'dismissed', 'setting:themeMode': 'converted', other: 'shown',
    });
  });

  it('handles concurrent and out-of-order updates without double-counting days', async () => {
    const identity = { actorId: historyActor, userId: null, deviceId, platform: 'android' };
    const usage = [{ featureKey: 'shorts', count: 1, durationMs: 10 }];
    const write = (day: string) => db.$executeRaw(featureSummaryBatch(
      identity, usage, day, new Date(day + 'T12:00:00Z'),
    ));
    await write('2026-12-14');
    await Promise.all(Array.from({ length: 8 }, () => write('2026-12-15')));
    await write('2026-12-14');
    const row = await db.userFeatureSummary.findUniqueOrThrow({
      where: { actorId_featureKey: { actorId: historyActor, featureKey: 'shorts' } },
    });
    expect(row).toMatchObject({ totalEvents: 10, totalDurationMs: 100n, activeDaysCount: 2, lastActiveDay: '2026-12-15' });
    expect(row.lastUsedAt.toISOString()).toBe('2026-12-15T12:00:00.000Z');
  });

  it('skips unchanged daily rows and updates changed values in bulk', async () => {
    const row = { date: usageDate, platform: 'android', featureKey: 'shorts', uniqueActors: 2,
      totalEvents: 3, totalDurationMs: 9007199254740993n, avgDurationMs: 10, repeat7dActors: 1 };
    await writeDailyUsage(db, [row]);
    const version = async () => (await db.$queryRaw<{ version: string }[]>(
      Prisma.sql`SELECT xmin::text AS version FROM "FeatureUsageDaily" WHERE date = ${usageDate}`,
    ))[0].version;
    const initial = await version();
    await writeDailyUsage(db, [row]);
    expect(await version()).toBe(initial);
    await writeDailyUsage(db, [{ ...row, totalEvents: 4 }, { ...row, featureKey: 'bible_reader' }]);
    expect(await version()).not.toBe(initial);
    const saved = await db.featureUsageDaily.findMany({ where: { date: usageDate } });
    expect(saved).toHaveLength(2);
    expect(saved.find(x => x.featureKey === 'shorts')).toMatchObject({ totalEvents: 4, totalDurationMs: 9007199254740993n });
  });
});

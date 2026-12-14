import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeFeatureKey } from './analytics.catalog';
import { formatUtcDate } from './analytics.service';

const RETENTION_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface DailyBucket {
  date: string;
  platform: string;
  featureKey: string;
  actors: Set<string>;
  totalEvents: number;
  totalDurationMs: bigint;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(utcDayStart: Date, deltaDays: number): Date {
  return new Date(utcDayStart.getTime() + deltaDays * MS_PER_DAY);
}

@Injectable()
export class AnalyticsRollupService {
  private readonly logger = new Logger(AnalyticsRollupService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handleHourlyRollup(): Promise<void> {
    try {
      const result = await this.runRollup(2);
      this.logger.log(
        `Hourly analytics rollup complete: ${result.rowsUpserted} rows upserted across ${result.daysProcessed} days`,
      );
    } catch (err: unknown) {
      this.logger.error(
        `Hourly analytics rollup failed: ${(err as Error)?.message ?? String(err)}`,
        (err as Error)?.stack,
      );
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handleRetentionCleanup(): Promise<number> {
    try {
      const cutoff = new Date(Date.now() - RETENTION_DAYS * MS_PER_DAY);
      const result = await this.prisma.analyticsEvent.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      if (result.count > 0) {
        this.logger.log(
          `Retention cleanup deleted ${result.count} analytics events older than ${RETENTION_DAYS} days`,
        );
      }
      return result.count;
    } catch (err: unknown) {
      this.logger.error(
        `Analytics retention cleanup failed: ${(err as Error)?.message ?? String(err)}`,
        (err as Error)?.stack,
      );
      return 0;
    }
  }

  /** Aggregates daily feature usage and 7-day repeat actors into `FeatureUsageDaily`. */
  async runRollup(days = 2): Promise<{ daysProcessed: number; rowsUpserted: number }> {
    const safeDays = Math.max(0, Math.floor(days));
    if (safeDays === 0) {
      return { daysProcessed: 0, rowsUpserted: 0 };
    }

    const todayStart = startOfUtcDay(new Date());
    const targetDates = new Set<string>();
    const targetDayStarts = new Map<string, Date>();
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = addUtcDays(todayStart, -i);
      const iso = formatUtcDate(d);
      targetDates.add(iso);
      targetDayStarts.set(iso, d);
    }

    const since = addUtcDays(todayStart, -(safeDays + 7));

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        eventType: { in: ['screen_view', 'feature_action'] },
        createdAt: { gte: since },
      },
      select: {
        actorId: true,
        platform: true,
        featureKey: true,
        durationMs: true,
        createdAt: true,
      },
    });

    const dailyBuckets = new Map<string, DailyBucket>();
    const actorDaysBySeries = new Map<string, Map<string, Set<string>>>();

    const recordSeriesEvent = (
      targetPlatform: string,
      date: string,
      featureKey: string,
      actorId: string,
      durationMs: bigint,
    ): void => {
      const seriesKey = `${targetPlatform}|${featureKey}`;
      let actorMap = actorDaysBySeries.get(seriesKey);
      if (!actorMap) {
        actorMap = new Map<string, Set<string>>();
        actorDaysBySeries.set(seriesKey, actorMap);
      }
      let daysSet = actorMap.get(actorId);
      if (!daysSet) {
        daysSet = new Set<string>();
        actorMap.set(actorId, daysSet);
      }
      daysSet.add(date);

      if (!targetDates.has(date)) {
        return;
      }

      const bucketKey = `${date}|${targetPlatform}|${featureKey}`;
      let bucket = dailyBuckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          date,
          platform: targetPlatform,
          featureKey,
          actors: new Set<string>(),
          totalEvents: 0,
          totalDurationMs: 0n,
        };
        dailyBuckets.set(bucketKey, bucket);
      }
      bucket.actors.add(actorId);
      bucket.totalEvents += 1;
      bucket.totalDurationMs += durationMs;
    };

    for (const ev of events) {
      const date = formatUtcDate(ev.createdAt);
      const featureKey = normalizeFeatureKey(ev.featureKey);
      const platform = ev.platform || 'unknown';
      const durationMs = BigInt(ev.durationMs ?? 0);

      if (platform !== 'all') {
        recordSeriesEvent(platform, date, featureKey, ev.actorId, durationMs);
      }
      recordSeriesEvent('all', date, featureKey, ev.actorId, durationMs);
    }

    let rowsUpserted = 0;

    for (const bucket of dailyBuckets.values()) {
      const dayStart = targetDayStarts.get(bucket.date)!;
      const windowStart = formatUtcDate(addUtcDays(dayStart, -6));
      const windowEnd = bucket.date;

      const actorMap = actorDaysBySeries.get(`${bucket.platform}|${bucket.featureKey}`);
      let repeat7dActors = 0;
      if (actorMap) {
        for (const daySet of actorMap.values()) {
          let activeInWindow = 0;
          for (const d of daySet) {
            if (d >= windowStart && d <= windowEnd) {
              activeInWindow += 1;
              if (activeInWindow >= 2) {
                repeat7dActors += 1;
                break;
              }
            }
          }
        }
      }

      const uniqueActors = bucket.actors.size;
      const totalEvents = bucket.totalEvents;
      const totalDurationMs = bucket.totalDurationMs;
      const avgDurationMs =
        totalEvents > 0 ? Math.round(Number(totalDurationMs) / totalEvents) : 0;

      await this.prisma.featureUsageDaily.upsert({
        where: {
          date_platform_featureKey: {
            date: bucket.date,
            platform: bucket.platform,
            featureKey: bucket.featureKey,
          },
        },
        create: {
          date: bucket.date,
          platform: bucket.platform,
          featureKey: bucket.featureKey,
          uniqueActors,
          totalEvents,
          totalDurationMs,
          avgDurationMs,
          repeat7dActors,
        },
        update: {
          uniqueActors,
          totalEvents,
          totalDurationMs,
          avgDurationMs,
          repeat7dActors,
        },
      });
      rowsUpserted += 1;
    }

    return { daysProcessed: safeDays, rowsUpserted };
  }
}

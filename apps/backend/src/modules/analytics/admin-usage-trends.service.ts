import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeFeatureKey } from './analytics.catalog';
import { formatUtcDate } from './analytics.service';
import {
  AdminAnalyticsPlatform,
  AdminTimeBasis,
} from './dto/admin-analytics.dto';
import {
  aggregateSessions,
  buildDailySeries,
  buildDaypartBreakdown,
  buildDurationBuckets,
  buildFeatureTrends,
  buildReturnCadence,
  buildVersionAdoption,
  computeWeekdayVsWeekend,
  DayBucket,
  DaypartAcc,
  FeatureAcc,
  getOrCreateFeatureAcc,
  getOrCreateVersionAcc,
  SessionAcc,
  SPARKLINE_DAYS,
  VersionAcc,
} from './usage-trends.builders';
import { computeOpsWindowsAndPulse } from './usage-trends.ops';
import {
  addUtcDays,
  clamp,
  clampTzOffset,
  computeTrendDeltaPct,
  DAYPART_DEFINITIONS,
  FEATURE_LABEL_MAP,
  getDaypartKey,
  MS_PER_DAY,
  round1,
  round2,
  shiftDateByMinutes,
  shiftEventTimestamp,
  startOfUtcDay,
} from './usage-trends.helpers';
import { DaypartKey, UsageTrendsResponse } from './usage-trends.types';

export * from './usage-trends.types';

const SESSION_IDLE_GAP_MS = 30 * 60 * 1000;
const LIVE_PULSE_WINDOW_MS = 15 * 60 * 1000;

interface RawEventRow {
  actorId: string;
  platform: string;
  appVersion: string | null;
  featureKey: string;
  durationMs: number;
  sessionId: string | null;
  metadata: unknown;
  createdAt: Date;
}

@Injectable()
export class AdminUsageTrendsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Computes operational usage timing, release readiness, trends, and session depth analytics. */
  async getUsageTrends(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'android',
    tzOffsetMinutes = 0,
    timeBasis: AdminTimeBasis = 'ops',
  ): Promise<UsageTrendsResponse> {
    const safeDays = clamp(
      Math.floor(Number.isFinite(days) ? days : 30),
      1,
      90,
    );
    const safeTzOffset = clampTzOffset(tzOffsetMinutes);
    const safeBasis: AdminTimeBasis =
      timeBasis === 'user_local' ? 'user_local' : 'ops';
    const now = new Date();
    const nowMs = now.getTime();
    const platformFilter = platform !== 'all' ? { platform } : {};

    const shiftedNow = shiftDateByMinutes(now, safeTzOffset);
    const todayOpsStart = startOfUtcDay(shiftedNow);
    const nowOpsDow = shiftedNow.getUTCDay();
    const nowOpsHour = shiftedNow.getUTCHours();

    const currentDates: string[] = [];
    const currentDateDows: number[] = [];
    const dayBucketMap = new Map<string, DayBucket>();
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = addUtcDays(todayOpsStart, -i);
      const iso = formatUtcDate(d);
      const dow = d.getUTCDay();
      currentDates.push(iso);
      currentDateDows.push(dow);
      dayBucketMap.set(iso, {
        date: iso,
        dow,
        actors: new Set<string>(),
        events: 0,
        platformActors: new Map<string, Set<string>>(),
      });
    }

    const firstCurrentDate = currentDates[0];
    const lastCurrentDate = currentDates[currentDates.length - 1];
    const nextDayAfterLastDate = formatUtcDate(addUtcDays(todayOpsStart, 1));
    const windowStartDay = addUtcDays(todayOpsStart, -(safeDays - 1));
    const prior30StartDate = formatUtcDate(addUtcDays(windowStartDay, -30));

    const prevDateSet = new Set<string>();
    for (let i = safeDays; i >= 1; i -= 1) {
      prevDateSet.add(formatUtcDate(addUtcDays(windowStartDay, -i)));
    }

    const trailing7Set = new Set<string>();
    const prior7Set = new Set<string>();
    for (let i = 0; i < 7; i += 1) {
      trailing7Set.add(formatUtcDate(addUtcDays(todayOpsStart, -i)));
      prior7Set.add(formatUtcDate(addUtcDays(todayOpsStart, -(i + 7))));
    }

    const trailing30Set = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      trailing30Set.add(formatUtcDate(addUtcDays(todayOpsStart, -i)));
    }

    const sparklineIndexMap = new Map<string, number>();
    for (let i = 0; i < SPARKLINE_DAYS; i += 1) {
      const d = formatUtcDate(
        addUtcDays(todayOpsStart, -(SPARKLINE_DAYS - 1 - i)),
      );
      sparklineIndexMap.set(d, i);
    }

    const lookbackDays = Math.max(safeDays + 30, 2 * safeDays, 30, 14) + 2;
    const queryStart = new Date(nowMs - lookbackDays * MS_PER_DAY);

    const rawEvents = (await this.prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: queryStart, lte: now },
        ...platformFilter,
      },
      select: {
        actorId: true,
        platform: true,
        appVersion: true,
        featureKey: true,
        durationMs: true,
        sessionId: true,
        metadata: true,
        createdAt: true,
      },
    })) as RawEventRow[];

    const sortedEvents = [...rawEvents].sort((a, b) => {
      const ta =
        a.createdAt instanceof Date
          ? a.createdAt.getTime()
          : new Date(a.createdAt).getTime();
      const tb =
        b.createdAt instanceof Date
          ? b.createdAt.getTime()
          : new Date(b.createdAt).getTime();
      return ta - tb;
    });

    const last15mCutoffMs = nowMs - LIVE_PULSE_WINDOW_MS;
    const last15mActors = new Set<string>();
    const prior30Actors = new Set<string>();
    const wauActors = new Set<string>();
    const mauActors = new Set<string>();
    const allCurrentActors = new Set<string>();
    const prevDayActors = new Map<string, Set<string>>();
    const opsActorsByDayHour = new Map<string, Set<string>>();
    const cadenceActorDays = new Map<string, Set<string>>();
    const sessions = new Map<string, SessionAcc>();
    const nullSessionState = new Map<
      string,
      { lastTs: number; lastDate: string; seq: number }
    >();
    const featureMap = new Map<string, FeatureAcc>();
    const versionMap = new Map<string, VersionAcc>();

    const daypartMap = new Map<DaypartKey, DaypartAcc>();
    for (const def of DAYPART_DEFINITIONS) {
      daypartMap.set(def.key, {
        events: 0,
        actors: new Set<string>(),
        featureCounts: new Map<string, number>(),
      });
    }

    let totalCurrentEvents = 0;
    let prevWindowEvents = 0;

    for (const ev of sortedEvents) {
      const createdAt =
        ev.createdAt instanceof Date ? ev.createdAt : new Date(ev.createdAt);
      const ts = createdAt.getTime();
      if (!Number.isFinite(ts) || ts > nowMs) continue;

      if (ts >= last15mCutoffMs) {
        last15mActors.add(ev.actorId);
      }

      const opsShifted = shiftDateByMinutes(createdAt, safeTzOffset);
      const opsDate = formatUtcDate(opsShifted);
      const opsHour = opsShifted.getUTCHours();
      if (dayBucketMap.has(opsDate)) {
        const slotKey = `${opsDate}|${opsHour}`;
        let slotActors = opsActorsByDayHour.get(slotKey);
        if (!slotActors) {
          slotActors = new Set<string>();
          opsActorsByDayHour.set(slotKey, slotActors);
        }
        slotActors.add(ev.actorId);
      }

      const basisShifted =
        safeBasis === 'user_local'
          ? shiftEventTimestamp(
              createdAt,
              ev.metadata,
              safeTzOffset,
              'user_local',
            )
          : opsShifted;
      const basisDate = formatUtcDate(basisShifted);
      const basisHour = basisShifted.getUTCHours();

      let inCurrentWindow = false;
      let seriesDate = basisDate;
      if (dayBucketMap.has(basisDate)) {
        inCurrentWindow = true;
      } else if (
        safeBasis === 'user_local' &&
        basisDate === nextDayAfterLastDate
      ) {
        inCurrentWindow = true;
        seriesDate = lastCurrentDate;
      }

      const effectiveDate = inCurrentWindow ? seriesDate : basisDate;

      if (basisDate >= prior30StartDate && basisDate < firstCurrentDate) {
        prior30Actors.add(ev.actorId);
      }

      if (trailing7Set.has(effectiveDate)) {
        wauActors.add(ev.actorId);
        let activeDays = cadenceActorDays.get(ev.actorId);
        if (!activeDays) {
          activeDays = new Set<string>();
          cadenceActorDays.set(ev.actorId, activeDays);
        }
        activeDays.add(effectiveDate);
      }

      if (trailing30Set.has(effectiveDate)) {
        mauActors.add(ev.actorId);
      }

      const appVersion =
        typeof ev.appVersion === 'string' && ev.appVersion.trim().length > 0
          ? ev.appVersion.trim()
          : 'unknown';
      const evPlatform =
        typeof ev.platform === 'string' && ev.platform.trim().length > 0
          ? ev.platform.trim()
          : 'unknown';

      if (trailing7Set.has(effectiveDate)) {
        getOrCreateVersionAcc(versionMap, appVersion, evPlatform).last7Actors.add(
          ev.actorId,
        );
      } else if (prior7Set.has(effectiveDate)) {
        getOrCreateVersionAcc(versionMap, appVersion, evPlatform).prev7Actors.add(
          ev.actorId,
        );
      }

      const normalizedFeature = normalizeFeatureKey(ev.featureKey ?? '');
      const isCatalogFeature =
        normalizedFeature !== 'other' &&
        FEATURE_LABEL_MAP.has(normalizedFeature);

      if (isCatalogFeature) {
        const sparkIdx = sparklineIndexMap.get(effectiveDate);
        if (sparkIdx !== undefined) {
          getOrCreateFeatureAcc(featureMap, normalizedFeature).sparkline[
            sparkIdx
          ] += 1;
        }
      }

      if (prevDateSet.has(basisDate)) {
        prevWindowEvents += 1;
        let prevSet = prevDayActors.get(basisDate);
        if (!prevSet) {
          prevSet = new Set<string>();
          prevDayActors.set(basisDate, prevSet);
        }
        prevSet.add(ev.actorId);
        if (isCatalogFeature) {
          getOrCreateFeatureAcc(featureMap, normalizedFeature).previousEvents +=
            1;
        }
      }

      if (!inCurrentWindow) continue;

      totalCurrentEvents += 1;
      allCurrentActors.add(ev.actorId);

      const dayBucket = dayBucketMap.get(seriesDate)!;
      dayBucket.events += 1;
      dayBucket.actors.add(ev.actorId);
      let platSet = dayBucket.platformActors.get(evPlatform);
      if (!platSet) {
        platSet = new Set<string>();
        dayBucket.platformActors.set(evPlatform, platSet);
      }
      platSet.add(ev.actorId);

      const daypartKey = getDaypartKey(basisHour);
      const daypartAcc = daypartMap.get(daypartKey)!;
      daypartAcc.events += 1;
      daypartAcc.actors.add(ev.actorId);
      if (isCatalogFeature) {
        daypartAcc.featureCounts.set(
          normalizedFeature,
          (daypartAcc.featureCounts.get(normalizedFeature) ?? 0) + 1,
        );
        const featAcc = getOrCreateFeatureAcc(featureMap, normalizedFeature);
        featAcc.currentEvents += 1;
        featAcc.daypartCounts.set(
          daypartKey,
          (featAcc.daypartCounts.get(daypartKey) ?? 0) + 1,
        );
      }

      const verAcc = getOrCreateVersionAcc(versionMap, appVersion, evPlatform);
      verAcc.actors.add(ev.actorId);
      verAcc.events += 1;
      if (!verAcc.firstSeenDate || seriesDate < verAcc.firstSeenDate) {
        verAcc.firstSeenDate = seriesDate;
      }
      if (!verAcc.lastSeenDate || seriesDate > verAcc.lastSeenDate) {
        verAcc.lastSeenDate = seriesDate;
      }

      const trimmedSessionId =
        typeof ev.sessionId === 'string' ? ev.sessionId.trim() : '';
      let sessionKey: string;
      if (trimmedSessionId.length > 0) {
        sessionKey = `${ev.actorId}::sid::${trimmedSessionId}`;
      } else {
        const prevNull = nullSessionState.get(ev.actorId);
        const seq =
          !prevNull ||
          ts - prevNull.lastTs > SESSION_IDLE_GAP_MS ||
          seriesDate !== prevNull.lastDate
            ? (prevNull?.seq ?? 0) + 1
            : prevNull.seq;
        nullSessionState.set(ev.actorId, {
          lastTs: ts,
          lastDate: seriesDate,
          seq,
        });
        sessionKey = `${ev.actorId}::auto::${seq}`;
      }

      const safeDurationMs =
        typeof ev.durationMs === 'number' && Number.isFinite(ev.durationMs)
          ? Math.max(0, ev.durationMs)
          : 0;
      const existingSession = sessions.get(sessionKey);
      if (!existingSession) {
        sessions.set(sessionKey, {
          date: seriesDate,
          durationMsSum: safeDurationMs,
          minTs: ts,
          maxTs: ts,
        });
      } else {
        existingSession.durationMsSum += safeDurationMs;
        if (ts < existingSession.minTs) existingSession.minTs = ts;
        if (ts > existingSession.maxTs) existingSession.maxTs = ts;
      }
    }

    const { sessionsByDate, durationBucketCounts, totalSessionDurationMs } =
      aggregateSessions(sessions);
    const { dailySeries, totalCurrentActorDays } = buildDailySeries({
      currentDates,
      dayBucketMap,
      prior30Actors,
      sessionsByDate,
    });

    let prevTotalActorDays = 0;
    for (const prevSet of prevDayActors.values()) {
      prevTotalActorDays += prevSet.size;
    }

    const currAvgDauRaw = totalCurrentActorDays / safeDays;
    const prevAvgDauRaw = prevTotalActorDays / safeDays;
    const avgDau = round1(currAvgDauRaw);
    const wau = wauActors.size;
    const mau = mauActors.size;
    const totalSessions = sessions.size;

    const { livePulse, maintenanceWindows } = computeOpsWindowsAndPulse({
      currentDates,
      currentDateDows,
      lastCurrentDate,
      nowOpsDow,
      nowOpsHour,
      safeTzOffset,
      opsActorsByDayHour,
      activeActorsLast15m: last15mActors.size,
      hasTraffic: totalCurrentEvents > 0,
    });

    return {
      days: safeDays,
      platform,
      tzOffsetMinutes: safeTzOffset,
      timeBasis: safeBasis,
      generatedAt: now.toISOString(),
      summary: {
        avgDau,
        wau,
        mau,
        stickinessPct:
          mau > 0 ? clamp(round1((avgDau / mau) * 100), 0, 100) : 0,
        totalSessions,
        avgSessionSec:
          totalSessions > 0
            ? round1(totalSessionDurationMs / totalSessions / 1000)
            : 0,
        sessionsPerUserPerDay:
          totalCurrentActorDays > 0
            ? round2(totalSessions / totalCurrentActorDays)
            : 0,
        dauTrendDeltaPct: computeTrendDeltaPct(currAvgDauRaw, prevAvgDauRaw),
        eventsTrendDeltaPct: computeTrendDeltaPct(
          totalCurrentEvents,
          prevWindowEvents,
        ),
        livePulse,
      },
      dailySeries,
      maintenanceWindows,
      daypartBreakdown: buildDaypartBreakdown(daypartMap, totalCurrentEvents),
      weekdayVsWeekend: computeWeekdayVsWeekend(dailySeries, currentDateDows),
      featureTrends: buildFeatureTrends(featureMap),
      versionAdoption: buildVersionAdoption(versionMap, allCurrentActors.size),
      sessionDepth: {
        durationBuckets: buildDurationBuckets(
          durationBucketCounts,
          totalSessions,
        ),
        returnCadence: buildReturnCadence(cadenceActorDays),
      },
    };
  }
}

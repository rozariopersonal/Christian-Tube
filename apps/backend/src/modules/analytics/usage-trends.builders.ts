import {
  clamp,
  computeTrendDeltaPct,
  DAYPART_DEFINITIONS,
  FEATURE_LABEL_MAP,
  round1,
} from './usage-trends.helpers';
import {
  DailyUsagePoint,
  DaypartKey,
  DaypartRow,
  DurationBucketKey,
  DurationBucketRow,
  FeatureTrendRow,
  ReturnCadenceKey,
  ReturnCadenceRow,
  VersionAdoptionRow,
  WeekdayVsWeekendSummary,
} from './usage-trends.types';

export const SPARKLINE_DAYS = 14;
const MAX_FEATURE_TRENDS = 6;
const MAX_VERSION_ROWS = 8;
const BASE_PLATFORMS = ['android', 'ios', 'web', 'desktop'] as const;

export interface DayBucket {
  date: string;
  dow: number;
  actors: Set<string>;
  events: number;
  platformActors: Map<string, Set<string>>;
}

export interface SessionAcc {
  date: string;
  durationMsSum: number;
  minTs: number;
  maxTs: number;
}

export interface DaypartAcc {
  events: number;
  actors: Set<string>;
  featureCounts: Map<string, number>;
}

export interface FeatureAcc {
  currentEvents: number;
  previousEvents: number;
  daypartCounts: Map<DaypartKey, number>;
  sparkline: number[];
}

export interface VersionAcc {
  appVersion: string;
  platform: string;
  actors: Set<string>;
  events: number;
  firstSeenDate: string;
  lastSeenDate: string;
  last7Actors: Set<string>;
  prev7Actors: Set<string>;
}

export function getOrCreateFeatureAcc(
  map: Map<string, FeatureAcc>,
  featureKey: string,
): FeatureAcc {
  let acc = map.get(featureKey);
  if (!acc) {
    acc = {
      currentEvents: 0,
      previousEvents: 0,
      daypartCounts: new Map<DaypartKey, number>(),
      sparkline: new Array<number>(SPARKLINE_DAYS).fill(0),
    };
    map.set(featureKey, acc);
  }
  return acc;
}

export function getOrCreateVersionAcc(
  map: Map<string, VersionAcc>,
  appVersion: string,
  platform: string,
): VersionAcc {
  const key = `${appVersion}\u0000${platform}`;
  let acc = map.get(key);
  if (!acc) {
    acc = {
      appVersion,
      platform,
      actors: new Set<string>(),
      events: 0,
      firstSeenDate: '',
      lastSeenDate: '',
      last7Actors: new Set<string>(),
      prev7Actors: new Set<string>(),
    };
    map.set(key, acc);
  }
  return acc;
}

export function aggregateSessions(sessions: Map<string, SessionAcc>): {
  sessionsByDate: Map<string, { count: number; totalDurationMs: number }>;
  durationBucketCounts: Record<DurationBucketKey, number>;
  totalSessionDurationMs: number;
} {
  const sessionsByDate = new Map<
    string,
    { count: number; totalDurationMs: number }
  >();
  const durationBucketCounts: Record<DurationBucketKey, number> = {
    under_1m: 0,
    '1_to_5m': 0,
    '5_to_15m': 0,
    over_15m: 0,
  };
  let totalSessionDurationMs = 0;

  for (const sess of sessions.values()) {
    const effectiveMs =
      sess.durationMsSum > 0
        ? sess.durationMsSum
        : Math.max(0, sess.maxTs - sess.minTs);
    totalSessionDurationMs += effectiveMs;

    const dayStat = sessionsByDate.get(sess.date) ?? {
      count: 0,
      totalDurationMs: 0,
    };
    dayStat.count += 1;
    dayStat.totalDurationMs += effectiveMs;
    sessionsByDate.set(sess.date, dayStat);

    if (effectiveMs < 60_000) {
      durationBucketCounts.under_1m += 1;
    } else if (effectiveMs < 300_000) {
      durationBucketCounts['1_to_5m'] += 1;
    } else if (effectiveMs < 900_000) {
      durationBucketCounts['5_to_15m'] += 1;
    } else {
      durationBucketCounts.over_15m += 1;
    }
  }

  return { sessionsByDate, durationBucketCounts, totalSessionDurationMs };
}

export function buildDailySeries(params: {
  currentDates: string[];
  dayBucketMap: Map<string, DayBucket>;
  prior30Actors: Set<string>;
  sessionsByDate: Map<string, { count: number; totalDurationMs: number }>;
}): { dailySeries: DailyUsagePoint[]; totalCurrentActorDays: number } {
  const { currentDates, dayBucketMap, prior30Actors, sessionsByDate } = params;
  const seenActors = new Set<string>(prior30Actors);
  const dailySeries: DailyUsagePoint[] = [];
  let totalCurrentActorDays = 0;

  for (let i = 0; i < currentDates.length; i += 1) {
    const date = currentDates[i];
    const bucket = dayBucketMap.get(date)!;
    let newActors = 0;
    let returningActors = 0;
    for (const actorId of bucket.actors) {
      if (seenActors.has(actorId)) {
        returningActors += 1;
      } else {
        newActors += 1;
      }
    }
    for (const actorId of bucket.actors) {
      seenActors.add(actorId);
    }

    const dau = bucket.actors.size;
    totalCurrentActorDays += dau;

    const daySessionStat = sessionsByDate.get(date);
    const daySessions = daySessionStat?.count ?? 0;
    const dayAvgSessionSec =
      daySessions > 0
        ? round1(daySessionStat!.totalDurationMs / daySessions / 1000)
        : 0;

    const byPlatform: Record<string, number> = {};
    for (const p of BASE_PLATFORMS) {
      byPlatform[p] = bucket.platformActors.get(p)?.size ?? 0;
    }
    for (const [p, set] of bucket.platformActors.entries()) {
      if (!(p in byPlatform)) {
        byPlatform[p] = set.size;
      }
    }

    let maSum = dau;
    const maStart = Math.max(0, i - 6);
    for (let j = maStart; j < i; j += 1) {
      maSum += dailySeries[j].dau;
    }
    const ma7Dau = round1(maSum / (i - maStart + 1));

    dailySeries.push({
      date,
      dau,
      newActors,
      returningActors,
      events: bucket.events,
      sessions: daySessions,
      avgSessionSec: dayAvgSessionSec,
      ma7Dau,
      byPlatform,
    });
  }

  return { dailySeries, totalCurrentActorDays };
}

export function computeWeekdayVsWeekend(
  dailySeries: DailyUsagePoint[],
  dows: number[],
): WeekdayVsWeekendSummary {
  let wdDau = 0;
  let wdEvents = 0;
  let wdCount = 0;
  let satDau = 0;
  let satCount = 0;
  let sunDau = 0;
  let sunCount = 0;
  let wkndEvents = 0;
  let wkndCount = 0;

  for (let i = 0; i < dailySeries.length; i += 1) {
    const point = dailySeries[i];
    const dow = dows[i];
    if (dow === 0) {
      sunDau += point.dau;
      sunCount += 1;
      wkndEvents += point.events;
      wkndCount += 1;
    } else if (dow === 6) {
      satDau += point.dau;
      satCount += 1;
      wkndEvents += point.events;
      wkndCount += 1;
    } else {
      wdDau += point.dau;
      wdEvents += point.events;
      wdCount += 1;
    }
  }

  const weekdayAvgDau = wdCount > 0 ? round1(wdDau / wdCount) : 0;
  const saturdayAvgDau = satCount > 0 ? round1(satDau / satCount) : 0;
  const sundayAvgDau = sunCount > 0 ? round1(sunDau / sunCount) : 0;
  const sundayLiftPct =
    weekdayAvgDau > 0
      ? round1(((sundayAvgDau - weekdayAvgDau) / weekdayAvgDau) * 100)
      : sundayAvgDau > 0
        ? 100
        : 0;
  const weekdayAvgEvents = wdCount > 0 ? round1(wdEvents / wdCount) : 0;
  const weekendAvgEvents = wkndCount > 0 ? round1(wkndEvents / wkndCount) : 0;

  return {
    weekdayAvgDau,
    saturdayAvgDau,
    sundayAvgDau,
    sundayLiftPct,
    weekdayAvgEvents,
    weekendAvgEvents,
  };
}

export function buildDaypartBreakdown(
  daypartMap: Map<DaypartKey, DaypartAcc>,
  totalCurrentEvents: number,
): DaypartRow[] {
  return DAYPART_DEFINITIONS.map((def) => {
    const acc = daypartMap.get(def.key)!;
    const topFeatures = Array.from(acc.featureCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([featureKey, count]) => ({
        featureKey,
        label: FEATURE_LABEL_MAP.get(featureKey) ?? featureKey,
        sharePct: acc.events > 0 ? round1((count / acc.events) * 100) : 0,
      }));

    return {
      key: def.key,
      label: def.label,
      events: acc.events,
      uniqueActors: acc.actors.size,
      sharePct:
        totalCurrentEvents > 0
          ? round1((acc.events / totalCurrentEvents) * 100)
          : 0,
      topFeatures,
    };
  });
}

export function buildFeatureTrends(
  featureMap: Map<string, FeatureAcc>,
): FeatureTrendRow[] {
  return Array.from(featureMap.entries())
    .filter(([, acc]) => acc.currentEvents > 0)
    .sort(
      (a, b) =>
        b[1].currentEvents - a[1].currentEvents ||
        b[1].previousEvents - a[1].previousEvents ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, MAX_FEATURE_TRENDS)
    .map(([featureKey, acc]) => {
      let peakDaypart: DaypartKey = 'early_morning';
      let peakCount = -1;
      for (const def of DAYPART_DEFINITIONS) {
        const cnt = acc.daypartCounts.get(def.key) ?? 0;
        if (cnt > peakCount) {
          peakCount = cnt;
          peakDaypart = def.key;
        }
      }
      return {
        featureKey,
        label: FEATURE_LABEL_MAP.get(featureKey) ?? featureKey,
        currentEvents: acc.currentEvents,
        previousEvents: acc.previousEvents,
        trendDeltaPct: computeTrendDeltaPct(
          acc.currentEvents,
          acc.previousEvents,
        ),
        peakDaypart,
        dailySparkline: acc.sparkline,
      };
    });
}

export function buildVersionAdoption(
  versionMap: Map<string, VersionAcc>,
  totalCurrentActors: number,
): VersionAdoptionRow[] {
  return Array.from(versionMap.values())
    .filter((acc) => acc.actors.size > 0)
    .sort(
      (a, b) =>
        b.actors.size - a.actors.size ||
        b.events - a.events ||
        a.appVersion.localeCompare(b.appVersion),
    )
    .slice(0, MAX_VERSION_ROWS)
    .map((acc) => ({
      appVersion: acc.appVersion,
      platform: acc.platform,
      activeActors: acc.actors.size,
      sharePct:
        totalCurrentActors > 0
          ? clamp(round1((acc.actors.size / totalCurrentActors) * 100), 0, 100)
          : 0,
      events: acc.events,
      firstSeenDate: acc.firstSeenDate,
      lastSeenDate: acc.lastSeenDate,
      trend7dPct: computeTrendDeltaPct(
        acc.last7Actors.size,
        acc.prev7Actors.size,
      ),
    }));
}

export function buildDurationBuckets(
  counts: Record<DurationBucketKey, number>,
  totalSessions: number,
): DurationBucketRow[] {
  const defs: Array<{ key: DurationBucketKey; label: string }> = [
    { key: 'under_1m', label: '< 1 min' },
    { key: '1_to_5m', label: '1–5 min' },
    { key: '5_to_15m', label: '5–15 min' },
    { key: 'over_15m', label: '15+ min' },
  ];
  return defs.map((def) => ({
    key: def.key,
    label: def.label,
    sessions: counts[def.key],
    sharePct:
      totalSessions > 0
        ? round1((counts[def.key] / totalSessions) * 100)
        : 0,
  }));
}

export function buildReturnCadence(
  cadenceActorDays: Map<string, Set<string>>,
): ReturnCadenceRow[] {
  const counts: Record<ReturnCadenceKey, number> = {
    '1_day': 0,
    '2_to_3_days': 0,
    '4_to_6_days': 0,
    daily: 0,
  };
  for (const daySet of cadenceActorDays.values()) {
    const n = daySet.size;
    if (n >= 7) {
      counts.daily += 1;
    } else if (n >= 4) {
      counts['4_to_6_days'] += 1;
    } else if (n >= 2) {
      counts['2_to_3_days'] += 1;
    } else if (n === 1) {
      counts['1_day'] += 1;
    }
  }
  const totalActors = cadenceActorDays.size;
  const defs: Array<{ key: ReturnCadenceKey; label: string }> = [
    { key: '1_day', label: '1 day/wk' },
    { key: '2_to_3_days', label: '2–3 days/wk' },
    { key: '4_to_6_days', label: '4–6 days/wk' },
    { key: 'daily', label: 'Daily (7/7)' },
  ];
  return defs.map((def) => ({
    key: def.key,
    label: def.label,
    actors: counts[def.key],
    sharePct:
      totalActors > 0 ? round1((counts[def.key] / totalActors) * 100) : 0,
  }));
}

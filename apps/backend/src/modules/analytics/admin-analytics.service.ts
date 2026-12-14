import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnalyticsPlatform,
  FEATURE_CATALOG,
  normalizeFeatureKey,
  SETTING_DEFAULTS,
} from './analytics.catalog';
import { formatUtcDate } from './analytics.service';
import { AdminAnalyticsPlatform } from './dto/admin-analytics.dto';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TRAILING_REPEAT_DAYS = 7;
const HIDDEN_GEM_ADOPTION_THRESHOLD = 30;
const MAX_HIDDEN_GEMS = 6;
const MAX_SETTING_DISTRIBUTION = 6;

export interface FeatureHeatmapRow {
  featureKey: string;
  label: string;
  activeActors: number;
  adoptionPct: number;
  totalEvents: number;
  eventsPerUser: number;
  avgDwellSec: number;
  repeat7dPct: number;
  hiddenGemScore: number;
  trendDeltaPct: number;
}

export interface NudgeFunnelSummary {
  totalShown: number;
  totalClicked: number;
  totalDismissed: number;
  totalConverted: number;
  ctrPct: number;
  treatmentConversionPct: number;
  holdoutConversionPct: number;
  liftPct: number;
}

export interface HeatmapResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  generatedAt: string;
  totalActiveActors: number;
  totalEvents: number;
  avgSessionDwellSec: number;
  features: FeatureHeatmapRow[];
  nudgeSummary: NudgeFunnelSummary;
}

export interface SettingDistributionItem {
  value: string;
  count: number;
  pct: number;
  isDefault: boolean;
}

export interface SettingHeatmapRow {
  settingKey: string;
  defaultValue: string | null;
  uniqueChangers: number;
  totalChanges: number;
  nonDefaultPct: number;
  toggleChurnPct: number;
  distribution: SettingDistributionItem[];
}

export interface SettingsHeatmapResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  generatedAt: string;
  settings: SettingHeatmapRow[];
}

export interface ActivityGridCell {
  dow: number;
  hour: number;
  events: number;
  uniqueActors: number;
}

export interface ActivityGridResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  generatedAt: string;
  maxEvents: number;
  cells: ActivityGridCell[];
}

export interface HiddenGemsResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  generatedAt: string;
  totalActiveActors: number;
  gems: FeatureHeatmapRow[];
}

interface FeatureCurrentBucket {
  actors: Set<string>;
  totalEvents: number;
  screenViewCount: number;
  screenViewDurationMs: number;
}

interface NudgeEventRow {
  cohort: string;
  status: string;
  clickedAt: Date | null;
  dismissedAt: Date | null;
  convertedAt: Date | null;
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeNudgeSummary(rows: NudgeEventRow[]): NudgeFunnelSummary {
  if (rows.length === 0) {
    return {
      totalShown: 0,
      totalClicked: 0,
      totalDismissed: 0,
      totalConverted: 0,
      ctrPct: 0,
      treatmentConversionPct: 0,
      holdoutConversionPct: 0,
      liftPct: 0,
    };
  }

  let totalShown = 0;
  let totalClicked = 0;
  let totalDismissed = 0;
  let totalConverted = 0;
  let holdoutTotal = 0;
  let holdoutConverted = 0;

  for (const row of rows) {
    const isConverted = row.status === 'converted' || row.convertedAt !== null;
    if (row.cohort === 'holdout') {
      holdoutTotal += 1;
      if (isConverted) holdoutConverted += 1;
      continue;
    }

    totalShown += 1;
    if (row.status === 'clicked' || row.clickedAt !== null) {
      totalClicked += 1;
    }
    if (row.status === 'dismissed' || row.dismissedAt !== null) {
      totalDismissed += 1;
    }
    if (isConverted) {
      totalConverted += 1;
    }
  }

  const ctrPct = totalShown > 0 ? round1((totalClicked / totalShown) * 100) : 0;
  const treatmentConversionPct =
    totalShown > 0 ? round1((totalConverted / totalShown) * 100) : 0;
  const holdoutConversionPct =
    holdoutTotal > 0 ? round1((holdoutConverted / holdoutTotal) * 100) : 0;
  const liftPct =
    holdoutTotal > 0 ? round1(treatmentConversionPct - holdoutConversionPct) : 0;

  return {
    totalShown,
    totalClicked,
    totalDismissed,
    totalConverted,
    ctrPct,
    treatmentConversionPct,
    holdoutConversionPct,
    liftPct,
  };
}

@Injectable()
export class AdminAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Computes the feature adoption, dwell, repeat usage, hidden-gem, and nudge heatmap. */
  async getHeatmap(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'all',
  ): Promise<HeatmapResponse> {
    const now = new Date();
    const currentStart = new Date(now.getTime() - days * MS_PER_DAY);
    const previousStart = new Date(now.getTime() - 2 * days * MS_PER_DAY);
    const trailing7dStart = new Date(now.getTime() - TRAILING_REPEAT_DAYS * MS_PER_DAY);
    const queryStart = new Date(
      Math.min(previousStart.getTime(), trailing7dStart.getTime()),
    );
    const platformFilter = platform !== 'all' ? { platform } : {};

    const [events, nudgeRows] = await Promise.all([
      this.prisma.analyticsEvent.findMany({
        where: {
          eventType: { in: ['screen_view', 'feature_action'] },
          createdAt: { gte: queryStart, lte: now },
          ...platformFilter,
        },
        select: {
          actorId: true,
          eventType: true,
          featureKey: true,
          durationMs: true,
          createdAt: true,
        },
      }),
      this.prisma.discoveryNudgeEvent.findMany({
        where: {
          shownAt: { gte: currentStart, lte: now },
          ...platformFilter,
        },
        select: {
          cohort: true,
          status: true,
          clickedAt: true,
          dismissedAt: true,
          convertedAt: true,
        },
      }),
    ]);

    const allCurrentActors = new Set<string>();
    let totalEvents = 0;
    let totalScreenViewCount = 0;
    let totalScreenViewDurationMs = 0;

    const currentByFeature = new Map<string, FeatureCurrentBucket>();
    const prevCountByFeature = new Map<string, number>();
    const trailing7dActorDaysByFeature = new Map<string, Map<string, Set<string>>>();

    const currentStartMs = currentStart.getTime();
    const previousStartMs = previousStart.getTime();
    const trailing7dStartMs = trailing7dStart.getTime();
    const nowMs = now.getTime();

    for (const ev of events) {
      const createdAt = ev.createdAt instanceof Date ? ev.createdAt : new Date(ev.createdAt);
      const ts = createdAt.getTime();
      if (ts > nowMs) continue;

      const featureKey = normalizeFeatureKey(ev.featureKey);
      const durationMs = ev.durationMs ?? 0;

      if (ts >= currentStartMs) {
        allCurrentActors.add(ev.actorId);
        totalEvents += 1;
        if (ev.eventType === 'screen_view') {
          totalScreenViewCount += 1;
          totalScreenViewDurationMs += durationMs;
        }

        let bucket = currentByFeature.get(featureKey);
        if (!bucket) {
          bucket = {
            actors: new Set<string>(),
            totalEvents: 0,
            screenViewCount: 0,
            screenViewDurationMs: 0,
          };
          currentByFeature.set(featureKey, bucket);
        }
        bucket.actors.add(ev.actorId);
        bucket.totalEvents += 1;
        if (ev.eventType === 'screen_view') {
          bucket.screenViewCount += 1;
          bucket.screenViewDurationMs += durationMs;
        }
      } else if (ts >= previousStartMs) {
        prevCountByFeature.set(featureKey, (prevCountByFeature.get(featureKey) ?? 0) + 1);
      }

      if (ts >= trailing7dStartMs) {
        let actorDays = trailing7dActorDaysByFeature.get(featureKey);
        if (!actorDays) {
          actorDays = new Map<string, Set<string>>();
          trailing7dActorDaysByFeature.set(featureKey, actorDays);
        }
        let daySet = actorDays.get(ev.actorId);
        if (!daySet) {
          daySet = new Set<string>();
          actorDays.set(ev.actorId, daySet);
        }
        daySet.add(formatUtcDate(createdAt));
      }
    }

    const totalActiveActors = allCurrentActors.size;
    const avgSessionDwellSec = round1(
      totalScreenViewDurationMs / Math.max(totalScreenViewCount, 1) / 1000,
    );

    const catalogEntries =
      platform === 'all'
        ? FEATURE_CATALOG
        : FEATURE_CATALOG.filter((entry) =>
            entry.platforms.includes(platform as AnalyticsPlatform),
          );

    const features: FeatureHeatmapRow[] = catalogEntries.map((entry) => {
      const bucket = currentByFeature.get(entry.key);
      const activeActors = bucket ? bucket.actors.size : 0;
      const featureEvents = bucket ? bucket.totalEvents : 0;
      const adoptionPct = clamp(
        round1((activeActors / Math.max(totalActiveActors, 1)) * 100),
        0,
        100,
      );
      const eventsPerUser = round1(featureEvents / Math.max(activeActors, 1));
      const avgDwellSec = bucket
        ? round1(
            bucket.screenViewDurationMs / Math.max(bucket.screenViewCount, 1) / 1000,
          )
        : 0;

      const trailingActors = trailing7dActorDaysByFeature.get(entry.key);
      let repeat7dActors = 0;
      if (trailingActors) {
        for (const daySet of trailingActors.values()) {
          if (daySet.size >= 2) {
            repeat7dActors += 1;
          }
        }
      }
      const trailingActorCount = trailingActors ? trailingActors.size : 0;
      const repeat7dPct =
        trailingActorCount > 0
          ? round1((repeat7dActors / trailingActorCount) * 100)
          : 0;

      const hiddenGemScore =
        activeActors === 0
          ? 0
          : round1(
              ((100 - adoptionPct) / 100) *
                (repeat7dPct * 0.6 + Math.min(avgDwellSec / 3, 40)),
            );

      const prevEvents = prevCountByFeature.get(entry.key) ?? 0;
      const trendDeltaPct =
        prevEvents === 0
          ? featureEvents > 0
            ? 100
            : 0
          : round1(((featureEvents - prevEvents) / prevEvents) * 100);

      return {
        featureKey: entry.key,
        label: entry.label,
        activeActors,
        adoptionPct,
        totalEvents: featureEvents,
        eventsPerUser,
        avgDwellSec,
        repeat7dPct,
        hiddenGemScore,
        trendDeltaPct,
      };
    });

    features.sort(
      (a, b) => b.adoptionPct - a.adoptionPct || b.totalEvents - a.totalEvents,
    );

    return {
      days,
      platform,
      generatedAt: now.toISOString(),
      totalActiveActors,
      totalEvents,
      avgSessionDwellSec,
      features,
      nudgeSummary: computeNudgeSummary(nudgeRows),
    };
  }

  /** Returns top under-adopted features (`adoptionPct < 30`) ranked by `hiddenGemScore`. */
  async getHiddenGems(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'all',
  ): Promise<HiddenGemsResponse> {
    const heatmap = await this.getHeatmap(days, platform);
    const gems = heatmap.features
      .filter(
        (row) => row.activeActors > 0 && row.adoptionPct < HIDDEN_GEM_ADOPTION_THRESHOLD,
      )
      .sort(
        (a, b) =>
          b.hiddenGemScore - a.hiddenGemScore ||
          b.repeat7dPct - a.repeat7dPct ||
          b.avgDwellSec - a.avgDwellSec,
      )
      .slice(0, MAX_HIDDEN_GEMS);

    return {
      days: heatmap.days,
      platform: heatmap.platform,
      generatedAt: heatmap.generatedAt,
      totalActiveActors: heatmap.totalActiveActors,
      gems,
    };
  }

  /** Aggregates setting value distribution, non-default adoption, and toggle churn. */
  async getSettingsHeatmap(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'all',
  ): Promise<SettingsHeatmapResponse> {
    const now = new Date();
    const since = new Date(now.getTime() - days * MS_PER_DAY);
    const platformFilter = platform !== 'all' ? { platform } : {};

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        eventType: 'setting_change',
        createdAt: { gte: since, lte: now },
        ...platformFilter,
      },
      select: {
        actorId: true,
        settingKey: true,
        settingValue: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const sortedEvents = [...events].sort((a, b) => {
      const ta = (a.createdAt instanceof Date ? a.createdAt : new Date(a.createdAt)).getTime();
      const tb = (b.createdAt instanceof Date ? b.createdAt : new Date(b.createdAt)).getTime();
      return ta - tb;
    });

    const perSettingActors = new Map<
      string,
      Map<string, { latestValue: string; changeCount: number }>
    >();
    const totalChangesBySetting = new Map<string, number>();
    const allKeys = new Set<string>(Object.keys(SETTING_DEFAULTS));

    for (const ev of sortedEvents) {
      if (!ev.settingKey || ev.settingValue === null || ev.settingValue === undefined) {
        continue;
      }
      const key = ev.settingKey;
      allKeys.add(key);
      totalChangesBySetting.set(key, (totalChangesBySetting.get(key) ?? 0) + 1);

      let actorMap = perSettingActors.get(key);
      if (!actorMap) {
        actorMap = new Map<string, { latestValue: string; changeCount: number }>();
        perSettingActors.set(key, actorMap);
      }

      const prev = actorMap.get(ev.actorId);
      if (prev) {
        prev.latestValue = ev.settingValue;
        prev.changeCount += 1;
      } else {
        actorMap.set(ev.actorId, {
          latestValue: ev.settingValue,
          changeCount: 1,
        });
      }
    }

    const settings: SettingHeatmapRow[] = Array.from(allKeys).map((settingKey) => {
      const hasDefault = Object.prototype.hasOwnProperty.call(
        SETTING_DEFAULTS,
        settingKey,
      );
      const defaultValue = hasDefault ? SETTING_DEFAULTS[settingKey] : null;
      const actorMap = perSettingActors.get(settingKey);
      const uniqueChangers = actorMap ? actorMap.size : 0;
      const totalChanges = totalChangesBySetting.get(settingKey) ?? 0;

      if (!actorMap || uniqueChangers === 0) {
        return {
          settingKey,
          defaultValue,
          uniqueChangers: 0,
          totalChanges: 0,
          nonDefaultPct: 0,
          toggleChurnPct: 0,
          distribution: [],
        };
      }

      let nonDefaultCount = 0;
      let churnCount = 0;
      const valueCounts = new Map<string, number>();

      for (const actorState of actorMap.values()) {
        if (!hasDefault || actorState.latestValue !== defaultValue) {
          nonDefaultCount += 1;
        }
        if (actorState.changeCount >= 2) {
          churnCount += 1;
        }
        valueCounts.set(
          actorState.latestValue,
          (valueCounts.get(actorState.latestValue) ?? 0) + 1,
        );
      }

      const distribution: SettingDistributionItem[] = Array.from(valueCounts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, MAX_SETTING_DISTRIBUTION)
        .map(([value, count]) => ({
          value,
          count,
          pct: round1((count / uniqueChangers) * 100),
          isDefault: hasDefault && value === defaultValue,
        }));

      return {
        settingKey,
        defaultValue,
        uniqueChangers,
        totalChanges,
        nonDefaultPct: round1((nonDefaultCount / uniqueChangers) * 100),
        toggleChurnPct: round1((churnCount / uniqueChangers) * 100),
        distribution,
      };
    });

    settings.sort(
      (a, b) =>
        b.totalChanges - a.totalChanges ||
        b.uniqueChangers - a.uniqueChangers ||
        a.settingKey.localeCompare(b.settingKey),
    );

    return {
      days,
      platform,
      generatedAt: now.toISOString(),
      settings,
    };
  }

  /** Aggregates events into a complete 7×24 UTC day-of-week by hour activity grid. */
  async getActivityGrid(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'all',
  ): Promise<ActivityGridResponse> {
    const now = new Date();
    const since = new Date(now.getTime() - days * MS_PER_DAY);
    const platformFilter = platform !== 'all' ? { platform } : {};

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: since, lte: now },
        ...platformFilter,
      },
      select: {
        actorId: true,
        createdAt: true,
      },
    });

    const buckets: { events: number; actors: Set<string> }[][] = Array.from(
      { length: 7 },
      () =>
        Array.from({ length: 24 }, () => ({
          events: 0,
          actors: new Set<string>(),
        })),
    );

    for (const ev of events) {
      const createdAt = ev.createdAt instanceof Date ? ev.createdAt : new Date(ev.createdAt);
      const dow = createdAt.getUTCDay();
      const hour = createdAt.getUTCHours();
      const cell = buckets[dow][hour];
      cell.events += 1;
      cell.actors.add(ev.actorId);
    }

    const cells: ActivityGridCell[] = [];
    let maxEvents = 0;

    for (let dow = 0; dow < 7; dow += 1) {
      for (let hour = 0; hour < 24; hour += 1) {
        const bucket = buckets[dow][hour];
        if (bucket.events > maxEvents) {
          maxEvents = bucket.events;
        }
        cells.push({
          dow,
          hour,
          events: bucket.events,
          uniqueActors: bucket.actors.size,
        });
      }
    }

    return {
      days,
      platform,
      generatedAt: now.toISOString(),
      maxEvents,
      cells,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnalyticsPlatform,
  FEATURE_CATALOG,
  normalizeFeatureKey,
  SETTING_DEFAULTS,
} from './analytics.catalog';
import { occurrenceForAnalytics } from './analytics-event-time';
import { formatUtcDate } from './analytics.service';
import {
  AdminAnalyticsPlatform,
  AdminTimeBasis,
} from './dto/admin-analytics.dto';
import {
  clampTzOffset,
  FEATURE_LABEL_MAP,
  shiftEventTimestamp,
} from './usage-trends.helpers';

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
  topFeatureKey?: string;
}

export interface ActivityGridResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  tzOffsetMinutes?: number;
  timeBasis?: AdminTimeBasis;
  featureKey?: string | null;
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

export interface VectorSourceRow {
  source: string;
  label: string;
  namespace: string;
  searches: number;
  zeroResultCount: number;
  zeroResultRatePct: number;
  degradedCount: number;
  degradedRatePct: number;
  avgLatencyMs: number;
  avgTopScore: number | null;
}

export interface LlmModelRow {
  model: string;
  calls: number;
  successCount: number;
  successRatePct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  totalTokens: number;
}

export interface AiSearchQualityResponse {
  days: number;
  platform: string;
  generatedAt: string;
  vectorSearch: {
    totalSearches: number;
    zeroResultCount: number;
    zeroResultRatePct: number;
    degradedCount: number;
    degradedRatePct: number;
    cacheHitRatePct: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    avgTopScore: number | null;
    totalResultClicks: number;
    ctrPct: number;
    avgClickedRank: number | null;
    reformulationCount: number;
    reformulationRatePct: number;
    bySource: VectorSourceRow[];
  };
  llmCalls: {
    totalCalls: number;
    successRatePct: number;
    cacheHitRatePct: number;
    fallbackRatePct: number;
    errorRatePct: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    totalTokens: number;
    queryChangedRatePct: number;
    byModel: LlmModelRow[];
  };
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

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

const VECTOR_SOURCE_LABELS: Record<string, string> = {
  video_vector: 'Video Search',
  bible_search: 'Bible Search',
  sermon_moments: 'Sermon Moments (Mobile)',
  sermon_vector_backend: 'Sermon Search (Backend)',
};

const RESULT_CLICK_ACTION_NAMES = new Set<string>([
  'result_click',
  'result_clicked',
  'search_result_click',
  'search_result_clicked',
  'search_result_tap',
  'result_tap',
  'vector_result_click',
  'vector_result_clicked',
  'moment_result_click',
  'moment_result_clicked',
  'moment_click',
  'video_result_click',
  'video_result_clicked',
  'bible_result_click',
  'bible_result_clicked',
  'sermon_result_click',
  'sermon_result_clicked',
]);

const REFORMULATION_ACTION_NAMES = new Set<string>([
  'search_reformulation',
  'query_reformulation',
  'reformulation',
  'reformulate',
  'search_reformulated',
  'query_reformulated',
]);

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readLatencyMs(
  durationMs: number | null | undefined,
  meta: Record<string, unknown>,
): number {
  const fromDuration =
    typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0
      ? durationMs
      : null;
  const fromMeta = readFiniteNumber(meta.latencyMs);
  if (fromDuration !== null && fromDuration > 0) {
    return Math.round(fromDuration);
  }
  if (fromMeta !== null && fromMeta >= 0) {
    return Math.round(fromMeta);
  }
  return fromDuration !== null ? Math.round(fromDuration) : 0;
}

function computeLatencyPercentiles(latencies: number[]): {
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
} {
  if (latencies.length === 0) {
    return { avgLatencyMs: 0, p50LatencyMs: 0, p95LatencyMs: 0 };
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p50Idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(0.5 * sorted.length) - 1),
  );
  const p95Idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(0.95 * sorted.length) - 1),
  );
  return {
    avgLatencyMs: Math.round(sum / sorted.length),
    p50LatencyMs: Math.round(sorted[p50Idx]),
    p95LatencyMs: Math.round(sorted[p95Idx]),
  };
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
    platform: AdminAnalyticsPlatform | string = 'android',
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
    platform: AdminAnalyticsPlatform | string = 'android',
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
    platform: AdminAnalyticsPlatform | string = 'android',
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

  /** Aggregates events into a complete 7×24 day-of-week by hour activity grid. */
  async getActivityGrid(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'android',
    tzOffsetMinutes = 0,
    timeBasis: AdminTimeBasis = 'ops',
    featureKey?: string,
  ): Promise<ActivityGridResponse> {
    const now = new Date();
    const since = new Date(now.getTime() - days * MS_PER_DAY);
    const safeTzOffset = clampTzOffset(tzOffsetMinutes);
    const safeBasis: AdminTimeBasis =
      timeBasis === 'user_local' ? 'user_local' : 'ops';
    const trimmedFeatureKey =
      typeof featureKey === 'string' &&
      featureKey.trim().length > 0 &&
      featureKey.trim() !== 'all'
        ? featureKey.trim()
        : undefined;

    const platformFilter = platform !== 'all' ? { platform } : {};
    const featureFilter = trimmedFeatureKey
      ? { featureKey: trimmedFeatureKey }
      : {};

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        createdAt: { gte: since, lte: now },
        ...platformFilter,
        ...featureFilter,
      },
      select: {
        actorId: true,
        featureKey: true,
        metadata: true,
        clientTimestamp: true,
        createdAt: true,
      },
    });

    const buckets: {
      events: number;
      actors: Set<string>;
      featureCounts: Map<string, number>;
    }[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => ({
        events: 0,
        actors: new Set<string>(),
        featureCounts: new Map<string, number>(),
      })),
    );

    for (const ev of events) {
      const time = occurrenceForAnalytics(ev, now);
      if (!time || time.occurredAt < since) continue;
      const shifted = shiftEventTimestamp(
        time.occurredAt,
        ev.metadata,
        safeTzOffset,
        safeBasis,
      );
      const dow = shifted.getUTCDay();
      const hour = shifted.getUTCHours();
      const cell = buckets[dow][hour];
      cell.events += 1;
      cell.actors.add(ev.actorId);

      if (typeof ev.featureKey === 'string' && ev.featureKey.trim().length > 0) {
        const normalized = normalizeFeatureKey(ev.featureKey);
        if (normalized !== 'other' && FEATURE_LABEL_MAP.has(normalized)) {
          cell.featureCounts.set(
            normalized,
            (cell.featureCounts.get(normalized) ?? 0) + 1,
          );
        }
      }
    }

    const cells: ActivityGridCell[] = [];
    let maxEvents = 0;

    for (let dow = 0; dow < 7; dow += 1) {
      for (let hour = 0; hour < 24; hour += 1) {
        const bucket = buckets[dow][hour];
        if (bucket.events > maxEvents) {
          maxEvents = bucket.events;
        }
        let topFeatureKey: string | undefined;
        let topFeatureCount = 0;
        for (const [key, count] of bucket.featureCounts.entries()) {
          if (
            count > topFeatureCount ||
            (count === topFeatureCount &&
              topFeatureKey !== undefined &&
              key < topFeatureKey)
          ) {
            topFeatureKey = key;
            topFeatureCount = count;
          }
        }
        const cell: ActivityGridCell = {
          dow,
          hour,
          events: bucket.events,
          uniqueActors: bucket.actors.size,
          ...(topFeatureKey ? { topFeatureKey } : {}),
        };
        cells.push(cell);
      }
    }

    return {
      days,
      platform,
      tzOffsetMinutes: safeTzOffset,
      timeBasis: safeBasis,
      ...(trimmedFeatureKey ? { featureKey: trimmedFeatureKey } : {}),
      generatedAt: now.toISOString(),
      maxEvents,
      cells,
    };
  }

  /** Aggregates vector search quality, CTR, reformulation, and LLM call telemetry. */
  async getAiSearchQuality(
    days = 30,
    platform: AdminAnalyticsPlatform | string = 'android',
  ): Promise<AiSearchQualityResponse> {
    const now = new Date();
    const since = new Date(now.getTime() - days * MS_PER_DAY);
    const platformFilter = platform !== 'all' ? { platform } : {};

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        eventType: { in: ['vector_search', 'llm_call', 'feature_action'] },
        createdAt: { gte: since },
        ...platformFilter,
      },
      select: {
        eventType: true,
        featureKey: true,
        actionName: true,
        durationMs: true,
        metadata: true,
        createdAt: true,
      },
    });

    interface VectorSourceAccumulator {
      source: string;
      namespace: string;
      searches: number;
      zeroResultCount: number;
      degradedCount: number;
      latencySumMs: number;
      topScores: number[];
    }

    interface LlmModelAccumulator {
      model: string;
      calls: number;
      successCount: number;
      latencies: number[];
      totalTokens: number;
    }

    let totalSearches = 0;
    let zeroResultCount = 0;
    let degradedCount = 0;
    let vectorCacheHitCount = 0;
    const vectorLatencies: number[] = [];
    const vectorTopScores: number[] = [];
    let totalResultClicks = 0;
    const clickedRanks: number[] = [];
    let reformulationCount = 0;
    const sourceMap = new Map<string, VectorSourceAccumulator>();

    let totalCalls = 0;
    let llmSuccessCount = 0;
    let llmCacheHitCount = 0;
    let llmFallbackCount = 0;
    let llmErrorCount = 0;
    const llmLatencies: number[] = [];
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalTokens = 0;
    let queryChangedCount = 0;
    const modelMap = new Map<string, LlmModelAccumulator>();

    for (const ev of events) {
      const meta = asRecord(ev.metadata);

      if (ev.eventType === 'vector_search') {
        totalSearches += 1;

        const rawSource =
          typeof meta.source === 'string' && meta.source.trim().length > 0
            ? meta.source.trim()
            : typeof ev.featureKey === 'string' &&
                ev.featureKey.trim().length > 0 &&
                ev.featureKey.trim() !== 'other'
              ? ev.featureKey.trim()
              : 'unknown';
        const rawNamespace =
          typeof meta.namespace === 'string' && meta.namespace.trim().length > 0
            ? meta.namespace.trim()
            : '';

        const resultCount = readFiniteNumber(
          meta.resultCount ?? meta.hitCount ?? meta.count,
        );
        const isZeroResult =
          meta.zeroResult === true || (resultCount !== null && resultCount <= 0);
        const isDegraded = meta.degraded === true || meta.status === 'degraded';
        const isCacheHit =
          meta.cacheHit === true || meta.cached === true || meta.status === 'cache_hit';
        const latencyMs = readLatencyMs(ev.durationMs, meta);
        const topScore = readFiniteNumber(
          meta.topScore ?? meta.maxScore ?? meta.bestScore,
        );

        if (isZeroResult) zeroResultCount += 1;
        if (isDegraded) degradedCount += 1;
        if (isCacheHit) vectorCacheHitCount += 1;
        vectorLatencies.push(latencyMs);
        if (topScore !== null) vectorTopScores.push(topScore);

        if (
          meta.isReformulation === true ||
          meta.reformulated === true ||
          meta.reformulation === true
        ) {
          reformulationCount += 1;
        }

        let bucket = sourceMap.get(rawSource);
        if (!bucket) {
          bucket = {
            source: rawSource,
            namespace: rawNamespace,
            searches: 0,
            zeroResultCount: 0,
            degradedCount: 0,
            latencySumMs: 0,
            topScores: [],
          };
          sourceMap.set(rawSource, bucket);
        }
        if (!bucket.namespace && rawNamespace) {
          bucket.namespace = rawNamespace;
        }
        bucket.searches += 1;
        if (isZeroResult) bucket.zeroResultCount += 1;
        if (isDegraded) bucket.degradedCount += 1;
        bucket.latencySumMs += latencyMs;
        if (topScore !== null) bucket.topScores.push(topScore);
        continue;
      }

      if (ev.eventType === 'feature_action') {
        const action = typeof ev.actionName === 'string'
          ? ev.actionName.trim().toLowerCase()
          : '';
        if (RESULT_CLICK_ACTION_NAMES.has(action)) {
          totalResultClicks += 1;
          const rank = readFiniteNumber(
            meta.rank ?? meta.clickedRank ?? meta.resultRank ?? meta.position,
          );
          if (rank !== null && rank >= 0) {
            clickedRanks.push(rank);
          }
        } else if (REFORMULATION_ACTION_NAMES.has(action)) {
          reformulationCount += 1;
        }
        continue;
      }

      if (ev.eventType === 'llm_call') {
        totalCalls += 1;
        const model =
          typeof meta.model === 'string' && meta.model.trim().length > 0
            ? meta.model.trim()
            : 'unknown';

        const actionStatus =
          typeof ev.actionName === 'string'
            ? ev.actionName.trim().toLowerCase()
            : '';
        const rawStatus =
          typeof meta.status === 'string' && meta.status.trim().length > 0
            ? meta.status.trim().toLowerCase()
            : ['ok', 'success', 'cache_hit', 'fallback', 'error', 'failed'].includes(
                  actionStatus,
                )
              ? actionStatus
              : '';

        const isError =
          rawStatus === 'error' ||
          rawStatus === 'failed' ||
          rawStatus === 'timeout' ||
          rawStatus === 'rate_limited' ||
          meta.error === true ||
          meta.success === false;
        const isCacheHit =
          !isError &&
          (rawStatus === 'cache_hit' || meta.cacheHit === true || meta.cached === true);
        const isFallback =
          !isError &&
          !isCacheHit &&
          (rawStatus === 'fallback' ||
            meta.fallback === true ||
            meta.usedFallback === true ||
            (readFiniteNumber(meta.fallbackAttempts) ?? 0) > 0);
        const isSuccess = !isError;

        if (isError) {
          llmErrorCount += 1;
        } else {
          llmSuccessCount += 1;
        }
        if (isCacheHit) llmCacheHitCount += 1;
        if (isFallback) llmFallbackCount += 1;

        const latencyMs = readLatencyMs(ev.durationMs, meta);
        llmLatencies.push(latencyMs);

        const promptTokens = Math.max(
          0,
          readFiniteNumber(
            meta.promptTokens ?? meta.inputTokens ?? meta.promptTokenCount,
          ) ?? 0,
        );
        const completionTokens = Math.max(
          0,
          readFiniteNumber(
            meta.completionTokens ?? meta.outputTokens ?? meta.candidatesTokenCount,
          ) ?? 0,
        );
        const explicitTotalTokens = readFiniteNumber(
          meta.totalTokens ?? meta.totalTokenCount,
        );
        const eventTotalTokens =
          explicitTotalTokens !== null
            ? Math.max(0, explicitTotalTokens)
            : promptTokens + completionTokens;

        totalPromptTokens += promptTokens;
        totalCompletionTokens += completionTokens;
        totalTokens += eventTotalTokens;

        if (
          meta.queryChanged === true ||
          meta.changedQuery === true ||
          meta.changed === true
        ) {
          queryChangedCount += 1;
        }

        let modelBucket = modelMap.get(model);
        if (!modelBucket) {
          modelBucket = {
            model,
            calls: 0,
            successCount: 0,
            latencies: [],
            totalTokens: 0,
          };
          modelMap.set(model, modelBucket);
        }
        modelBucket.calls += 1;
        if (isSuccess) modelBucket.successCount += 1;
        modelBucket.latencies.push(latencyMs);
        modelBucket.totalTokens += eventTotalTokens;
      }
    }

    const vectorLatencyStats = computeLatencyPercentiles(vectorLatencies);
    const avgTopScore =
      vectorTopScores.length > 0
        ? round2(
            vectorTopScores.reduce((acc, s) => acc + s, 0) / vectorTopScores.length,
          )
        : null;
    const avgClickedRank =
      clickedRanks.length > 0
        ? round1(clickedRanks.reduce((acc, r) => acc + r, 0) / clickedRanks.length)
        : null;

    const bySource: VectorSourceRow[] = Array.from(sourceMap.values())
      .map((bucket) => ({
        source: bucket.source,
        label: VECTOR_SOURCE_LABELS[bucket.source] ?? bucket.source,
        namespace: bucket.namespace || 'default',
        searches: bucket.searches,
        zeroResultCount: bucket.zeroResultCount,
        zeroResultRatePct:
          bucket.searches > 0
            ? round1((bucket.zeroResultCount / bucket.searches) * 100)
            : 0,
        degradedCount: bucket.degradedCount,
        degradedRatePct:
          bucket.searches > 0
            ? round1((bucket.degradedCount / bucket.searches) * 100)
            : 0,
        avgLatencyMs:
          bucket.searches > 0 ? Math.round(bucket.latencySumMs / bucket.searches) : 0,
        avgTopScore:
          bucket.topScores.length > 0
            ? round2(
                bucket.topScores.reduce((acc, s) => acc + s, 0) /
                  bucket.topScores.length,
              )
            : null,
      }))
      .sort(
        (a, b) => b.searches - a.searches || a.source.localeCompare(b.source),
      );

    const llmLatencyStats = computeLatencyPercentiles(llmLatencies);
    const byModel: LlmModelRow[] = Array.from(modelMap.values())
      .map((bucket) => {
        const stats = computeLatencyPercentiles(bucket.latencies);
        return {
          model: bucket.model,
          calls: bucket.calls,
          successCount: bucket.successCount,
          successRatePct:
            bucket.calls > 0
              ? round1((bucket.successCount / bucket.calls) * 100)
              : 0,
          avgLatencyMs: stats.avgLatencyMs,
          p95LatencyMs: stats.p95LatencyMs,
          totalTokens: Math.round(bucket.totalTokens),
        };
      })
      .sort((a, b) => b.calls - a.calls || a.model.localeCompare(b.model));

    return {
      days,
      platform,
      generatedAt: now.toISOString(),
      vectorSearch: {
        totalSearches,
        zeroResultCount,
        zeroResultRatePct:
          totalSearches > 0 ? round1((zeroResultCount / totalSearches) * 100) : 0,
        degradedCount,
        degradedRatePct:
          totalSearches > 0 ? round1((degradedCount / totalSearches) * 100) : 0,
        cacheHitRatePct:
          totalSearches > 0 ? round1((vectorCacheHitCount / totalSearches) * 100) : 0,
        avgLatencyMs: vectorLatencyStats.avgLatencyMs,
        p50LatencyMs: vectorLatencyStats.p50LatencyMs,
        p95LatencyMs: vectorLatencyStats.p95LatencyMs,
        avgTopScore,
        totalResultClicks,
        ctrPct:
          totalSearches > 0 ? round1((totalResultClicks / totalSearches) * 100) : 0,
        avgClickedRank,
        reformulationCount,
        reformulationRatePct:
          totalSearches > 0 ? round1((reformulationCount / totalSearches) * 100) : 0,
        bySource,
      },
      llmCalls: {
        totalCalls,
        successRatePct:
          totalCalls > 0 ? round1((llmSuccessCount / totalCalls) * 100) : 0,
        cacheHitRatePct:
          totalCalls > 0 ? round1((llmCacheHitCount / totalCalls) * 100) : 0,
        fallbackRatePct:
          totalCalls > 0 ? round1((llmFallbackCount / totalCalls) * 100) : 0,
        errorRatePct:
          totalCalls > 0 ? round1((llmErrorCount / totalCalls) * 100) : 0,
        avgLatencyMs: llmLatencyStats.avgLatencyMs,
        p50LatencyMs: llmLatencyStats.p50LatencyMs,
        p95LatencyMs: llmLatencyStats.p95LatencyMs,
        totalPromptTokens: Math.round(totalPromptTokens),
        totalCompletionTokens: Math.round(totalCompletionTokens),
        totalTokens: Math.round(totalTokens),
        queryChangedRatePct:
          totalCalls > 0 ? round1((queryChangedCount / totalCalls) * 100) : 0,
        byModel,
      },
    };
  }
}

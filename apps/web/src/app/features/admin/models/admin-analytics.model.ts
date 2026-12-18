export type AdminAnalyticsPlatform =
  | 'all'
  | 'android'
  | 'ios'
  | 'web'
  | 'desktop'
  | 'backend';

export type AdminTimeBasis = 'ops' | 'user_local';

export type AdminTimeMode = 'ops' | 'utc' | 'user_local';

export type LivePulseStatus = 'quiet' | 'normal' | 'busy' | 'peak' | 'insufficient_data';

export type MaintenanceRisk = 'safe' | 'low' | 'moderate';

export type DaypartKey =
  | 'early_morning'
  | 'morning'
  | 'afternoon'
  | 'evening'
  | 'night';

export type DurationBucketKey =
  | 'under_1m'
  | '1_to_5m'
  | '5_to_15m'
  | 'over_15m';

export type ReturnCadenceKey =
  | '1_day'
  | '2_to_3_days'
  | '4_to_6_days'
  | 'daily';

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

export interface RollupResponse {
  daysProcessed: number;
  rowsUpserted: number;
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
  platform: AdminAnalyticsPlatform | string;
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

export interface LivePulseSummary {
  activeActorsLast15m: number;
  typicalActorsForSlot: number;
  status: LivePulseStatus;
  dataStatus?: 'observed' | 'insufficient_data';
  safeToDeployNow: boolean;
}

export interface UsageTrendsSummary {
  avgDau: number;
  wau: number;
  mau: number;
  stickinessPct: number;
  totalSessions: number;
  avgSessionSec: number;
  sessionsPerUserPerDay: number;
  dauTrendDeltaPct: number;
  eventsTrendDeltaPct: number;
  livePulse: LivePulseSummary;
}

export interface DailyUsagePoint {
  date: string;
  dau: number;
  newActors: number;
  returningActors: number;
  events: number;
  sessions: number;
  avgSessionSec: number;
  ma7Dau: number;
  byPlatform: Record<string, number>;
}

export interface RecommendedMaintenanceWindow {
  rank: number;
  dow: number;
  startHour: number;
  endHour: number;
  utcLabel: string;
  localLabel: string;
  avgActiveActors: number;
  pctOfDailyPeak: number;
  risk: MaintenanceRisk;
}

export interface PeakWindow {
  dow: number;
  startHour: number;
  endHour: number;
  localLabel: string;
  avgActiveActors: number;
  pctOfDailyPeak: number;
}

export interface DaypartTopFeature {
  featureKey: string;
  label: string;
  sharePct: number;
}

export interface DaypartRow {
  key: DaypartKey;
  label: string;
  events: number;
  uniqueActors: number;
  sharePct: number;
  topFeatures: DaypartTopFeature[];
}

export interface WeekdayVsWeekendSummary {
  weekdayAvgDau: number;
  saturdayAvgDau: number;
  sundayAvgDau: number;
  sundayLiftPct: number;
  weekdayAvgEvents: number;
  weekendAvgEvents: number;
}

export interface FeatureTrendRow {
  featureKey: string;
  label: string;
  currentEvents: number;
  previousEvents: number;
  trendDeltaPct: number;
  peakDaypart: DaypartKey;
  dailySparkline: number[];
}

export interface VersionAdoptionRow {
  appVersion: string;
  platform: string;
  activeActors: number;
  sharePct: number;
  events: number;
  firstSeenDate: string;
  lastSeenDate: string;
  trend7dPct: number;
}

export interface DurationBucketRow {
  key: DurationBucketKey;
  label: string;
  sessions: number;
  sharePct: number;
}

export interface ReturnCadenceRow {
  key: ReturnCadenceKey;
  label: string;
  actors: number;
  sharePct: number;
}

export interface UsageTrendsResponse {
  days: number;
  platform: AdminAnalyticsPlatform | string;
  tzOffsetMinutes: number;
  timeBasis: AdminTimeBasis;
  generatedAt: string;
  summary: UsageTrendsSummary;
  dailySeries: DailyUsagePoint[];
  maintenanceWindows: {
    recommended: RecommendedMaintenanceWindow[];
    avoidPeaks: PeakWindow[];
  };
  daypartBreakdown: DaypartRow[];
  weekdayVsWeekend: WeekdayVsWeekendSummary;
  featureTrends: FeatureTrendRow[];
  versionAdoption: VersionAdoptionRow[];
  sessionDepth: {
    durationBuckets: DurationBucketRow[];
    returnCadence: ReturnCadenceRow[];
  };
}

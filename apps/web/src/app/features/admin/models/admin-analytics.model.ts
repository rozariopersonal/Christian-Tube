export type AdminAnalyticsPlatform =
  | 'all'
  | 'android'
  | 'ios'
  | 'web'
  | 'desktop'
  | 'backend';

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

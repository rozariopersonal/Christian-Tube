export type AdminAnalyticsPlatform = 'all' | 'android' | 'ios' | 'web' | 'desktop';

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

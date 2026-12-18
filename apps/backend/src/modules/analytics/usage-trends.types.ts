import { AdminTimeBasis } from './dto/admin-analytics.dto';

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

export interface LivePulseSummary {
  activeActorsLast15m: number;
  typicalActorsForSlot: number;
  status: LivePulseStatus;
  dataStatus?: 'observed' | 'insufficient_data';
  /** Retained only for older client compatibility; never grants release approval. */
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
  platform: string;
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

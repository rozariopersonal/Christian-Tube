import { FEATURE_CATALOG } from './analytics.catalog';
import { AdminTimeBasis } from './dto/admin-analytics.dto';
import {
  DaypartKey,
  LivePulseStatus,
  LivePulseSummary,
  MaintenanceRisk,
  PeakWindow,
  RecommendedMaintenanceWindow,
} from './usage-trends.types';

export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MIN_TZ_OFFSET = -720;
export const MAX_TZ_OFFSET = 840;
const MINUTES_PER_WEEK = 7 * 24 * 60;
const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface DaypartDefinition {
  key: DaypartKey;
  label: string;
}

export const DAYPART_DEFINITIONS: readonly DaypartDefinition[] = [
  { key: 'early_morning', label: 'Early Morning (5–8 AM)' },
  { key: 'morning', label: 'Morning (8 AM–12 PM)' },
  { key: 'afternoon', label: 'Afternoon (12–5 PM)' },
  { key: 'evening', label: 'Evening (5–9 PM)' },
  { key: 'night', label: 'Night (9 PM–5 AM)' },
];

export const FEATURE_LABEL_MAP: ReadonlyMap<string, string> = new Map(
  FEATURE_CATALOG.map((entry) => [entry.key, entry.label]),
);

export interface WindowCandidate {
  dow: number;
  startHour: number;
  linearIdx: number;
  avgActorsRaw: number;
  avgActiveActors: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function computeTrendDeltaPct(current: number, previous: number): number {
  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }
  return round1(((current - previous) / previous) * 100);
}

/** Clamps a timezone offset in minutes to the supported [-720, 840] integer range. */
export function clampTzOffset(offset: number): number {
  if (typeof offset !== 'number' || !Number.isFinite(offset)) {
    return 0;
  }
  return Math.round(clamp(offset, MIN_TZ_OFFSET, MAX_TZ_OFFSET));
}

/** Reads numeric `metadata.tzOffsetMinutes` clamped to [-720, 840], or falls back. */
export function readEventTzOffset(
  metadata: unknown,
  fallbackOffset: number,
): number {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const raw = (metadata as Record<string, unknown>).tzOffsetMinutes;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return clampTzOffset(raw);
    }
  }
  return clampTzOffset(fallbackOffset);
}

/** Shifts a Date by `offsetMinutes` so UTC accessors read wall-clock fields. */
export function shiftDateByMinutes(
  date: Date | string,
  offsetMinutes: number,
): Date {
  const base = date instanceof Date ? date : new Date(date);
  return new Date(base.getTime() + clampTzOffset(offsetMinutes) * MS_PER_MINUTE);
}

/** Shifts an event timestamp according to the selected `timeBasis` ('ops' or 'user_local'). */
export function shiftEventTimestamp(
  createdAt: Date | string,
  metadata: unknown,
  tzOffsetMinutes: number,
  timeBasis: AdminTimeBasis,
): Date {
  const effectiveOffset =
    timeBasis === 'user_local'
      ? readEventTzOffset(metadata, tzOffsetMinutes)
      : clampTzOffset(tzOffsetMinutes);
  return shiftDateByMinutes(createdAt, effectiveOffset);
}

export function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addUtcDays(utcDayStart: Date, deltaDays: number): Date {
  return new Date(utcDayStart.getTime() + deltaDays * MS_PER_DAY);
}

/** Maps a shifted local hour [0..23] to one of the 5 devotional dayparts. */
export function getDaypartKey(hour: number): DaypartKey {
  if (hour >= 5 && hour < 8) return 'early_morning';
  if (hour >= 8 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatMinutesAsHHMM(minuteOfDay: number): string {
  const hh = Math.floor(minuteOfDay / 60);
  const mm = minuteOfDay % 60;
  return `${pad2(hh)}:${pad2(mm)}`;
}

/** Formats an offset in minutes as `UTC` or `UTC+HH:MM` / `UTC-HH:MM`. */
export function formatOffsetSuffix(tzOffsetMinutes: number): string {
  const clamped = clampTzOffset(tzOffsetMinutes);
  if (clamped === 0) return 'UTC';
  const sign = clamped > 0 ? '+' : '-';
  const abs = Math.abs(clamped);
  return `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/** Formats local and UTC labels for a 2-hour window starting at `(dow, startHour)` in admin TZ. */
export function formatWindowLabels(
  dow: number,
  startHour: number,
  tzOffsetMinutes: number,
): { endHour: number; localLabel: string; utcLabel: string } {
  const clampedOffset = clampTzOffset(tzOffsetMinutes);
  const endHour = (startHour + 2) % 24;
  const suffix = formatOffsetSuffix(clampedOffset);
  const localLabel = `${DOW_NAMES[dow]} ${pad2(startHour)}:00\u2013${pad2(endHour)}:00 ${suffix}`;

  const localStartMin = dow * 1440 + startHour * 60;
  const utcStartMin =
    (((localStartMin - clampedOffset) % MINUTES_PER_WEEK) + MINUTES_PER_WEEK) %
    MINUTES_PER_WEEK;
  const utcEndMin = (utcStartMin + 120) % MINUTES_PER_WEEK;
  const utcDow = Math.floor(utcStartMin / 1440);
  const utcLabel = `${DOW_NAMES[utcDow]} ${formatMinutesAsHHMM(utcStartMin % 1440)}\u2013${formatMinutesAsHHMM(utcEndMin % 1440)} UTC`;

  return { endHour, localLabel, utcLabel };
}

function windowsOverlap(aIdx: number, bIdx: number): boolean {
  const forward = (aIdx - bIdx + 168) % 168;
  const backward = (bIdx - aIdx + 168) % 168;
  return forward < 2 || backward < 2;
}

function classifyMaintenanceRisk(pctOfDailyPeak: number): MaintenanceRisk {
  if (pctOfDailyPeak <= 15) return 'safe';
  if (pctOfDailyPeak <= 30) return 'low';
  return 'moderate';
}

/** Selects top 3 non-overlapping quietest windows and top 3 non-overlapping peak windows. */
export function selectMaintenanceWindows(
  candidates: WindowCandidate[],
  tzOffsetMinutes: number,
  hasTraffic: boolean,
): {
  recommended: RecommendedMaintenanceWindow[];
  avoidPeaks: PeakWindow[];
} {
  if (!hasTraffic || candidates.length === 0) {
    return { recommended: [], avoidPeaks: [] };
  }

  let peakRaw = 0;
  for (const c of candidates) {
    if (c.avgActorsRaw > peakRaw) {
      peakRaw = c.avgActorsRaw;
    }
  }
  if (peakRaw <= 0) {
    return { recommended: [], avoidPeaks: [] };
  }

  const quietSorted = [...candidates].sort(
    (a, b) =>
      a.avgActorsRaw - b.avgActorsRaw ||
      Math.abs(a.startHour - 3) - Math.abs(b.startHour - 3) ||
      a.dow - b.dow ||
      a.startHour - b.startHour,
  );

  const recommended: RecommendedMaintenanceWindow[] = [];
  const chosenRecIndices: number[] = [];
  for (const c of quietSorted) {
    if (recommended.length >= 3) break;
    if (chosenRecIndices.some((idx) => windowsOverlap(idx, c.linearIdx))) {
      continue;
    }
    chosenRecIndices.push(c.linearIdx);
    const pctOfDailyPeak = clamp(round1((c.avgActorsRaw / peakRaw) * 100), 0, 100);
    const { endHour, localLabel, utcLabel } = formatWindowLabels(
      c.dow,
      c.startHour,
      tzOffsetMinutes,
    );
    recommended.push({
      rank: recommended.length + 1,
      dow: c.dow,
      startHour: c.startHour,
      endHour,
      utcLabel,
      localLabel,
      avgActiveActors: c.avgActiveActors,
      pctOfDailyPeak,
      risk: classifyMaintenanceRisk(pctOfDailyPeak),
    });
  }

  const peakSorted = candidates
    .filter((c) => c.avgActorsRaw > 0)
    .sort(
      (a, b) =>
        b.avgActorsRaw - a.avgActorsRaw ||
        a.dow - b.dow ||
        a.startHour - b.startHour,
    );

  const avoidPeaks: PeakWindow[] = [];
  const chosenPeakIndices: number[] = [];
  for (const c of peakSorted) {
    if (avoidPeaks.length >= 3) break;
    if (chosenPeakIndices.some((idx) => windowsOverlap(idx, c.linearIdx))) {
      continue;
    }
    chosenPeakIndices.push(c.linearIdx);
    const pctOfDailyPeak = clamp(round1((c.avgActorsRaw / peakRaw) * 100), 0, 100);
    const { endHour, localLabel } = formatWindowLabels(
      c.dow,
      c.startHour,
      tzOffsetMinutes,
    );
    avoidPeaks.push({
      dow: c.dow,
      startHour: c.startHour,
      endHour,
      localLabel,
      avgActiveActors: c.avgActiveActors,
      pctOfDailyPeak,
    });
  }

  return { recommended, avoidPeaks };
}

/** Classifies current 15-minute traffic against typical slot traffic and overall peak traffic. */
export function classifyLivePulse(
  activeActorsLast15m: number,
  typicalActorsForSlot: number,
  overallAvgHourActors: number,
  overallPeakHourActors: number,
): LivePulseSummary {
  const typicalRounded = round1(typicalActorsForSlot);
  if (activeActorsLast15m <= 0) {
    return {
      activeActorsLast15m: 0,
      typicalActorsForSlot: typicalRounded,
      status: 'quiet',
      safeToDeployNow: true,
    };
  }

  let status: LivePulseStatus;
  if (typicalActorsForSlot > 0) {
    const ratio = activeActorsLast15m / typicalActorsForSlot;
    const pctOfPeak =
      overallPeakHourActors > 0
        ? (activeActorsLast15m / overallPeakHourActors) * 100
        : 100;

    if (
      ratio >= 1.75 ||
      (overallPeakHourActors > 0 &&
        activeActorsLast15m >= overallPeakHourActors * 0.85 &&
        ratio >= 1.1)
    ) {
      status = 'peak';
    } else if (ratio >= 1.25) {
      status = 'busy';
    } else if (
      ratio < 0.5 ||
      (overallPeakHourActors > 0 && pctOfPeak <= 15 && ratio < 0.85)
    ) {
      status = 'quiet';
    } else {
      status = 'normal';
    }
  } else {
    const baseline = overallAvgHourActors > 0 ? overallAvgHourActors : 4;
    const ratio = activeActorsLast15m / baseline;
    if (
      ratio >= 1.75 ||
      (overallPeakHourActors > 0 &&
        activeActorsLast15m >= overallPeakHourActors * 0.85)
    ) {
      status = 'peak';
    } else if (ratio >= 1.25) {
      status = 'busy';
    } else if (ratio < 0.5) {
      status = 'quiet';
    } else {
      status = 'normal';
    }
  }

  return {
    activeActorsLast15m,
    typicalActorsForSlot: typicalRounded,
    status,
    safeToDeployNow: status === 'quiet',
  };
}

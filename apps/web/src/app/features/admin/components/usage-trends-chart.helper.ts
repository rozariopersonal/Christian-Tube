import {
  DailyUsagePoint,
  DaypartKey,
  LivePulseStatus,
  LivePulseSummary,
  MaintenanceRisk,
} from '../models/admin-analytics.model';

export interface TrendChartBar {
  index: number;
  date: string;
  shortLabel: string;
  isSunday: boolean;
  dau: number;
  returningActors: number;
  newActors: number;
  events: number;
  sessions: number;
  ma7Dau: number;
  x: number;
  width: number;
  retY: number;
  retHeight: number;
  newY: number;
  newHeight: number;
  cx: number;
  maY: number;
}

export interface TrendChartGridLine {
  y: number;
  value: number;
}

export interface TrendChartAxisLabel {
  x: number;
  label: string;
}

export interface TrendChartModel {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  maxVal: number;
  hasData: boolean;
  gridLines: TrendChartGridLine[];
  bars: TrendChartBar[];
  maPolylinePoints: string;
  xAxisLabels: TrendChartAxisLabel[];
}

const FEATURE_LABELS: Readonly<Record<string, string>> = {
  video_feed: 'Video Feed',
  video_player: 'Video Player',
  video_watch: 'Video Watch',
  shorts: 'Shorts',
  bible_reader: 'Bible Reader',
  bible_search: 'Bible Search',
  bible_study: 'Bible Study',
  books: 'Books',
  articles: 'Articles',
  audio_sermons: 'Audio Sermons',
  songs: 'Worship Songs',
  words_feed: 'Daily Words',
  sermon_rag: 'Ask Sermons AI',
  video_search: 'Video Search',
  playlists: 'Playlists',
  channels: 'Channels',
  downloads: 'Offline Downloads',
  saved_scriptures: 'Saved Scriptures',
  history: 'Watch History',
  settings: 'Settings',
};

const DAYPART_SHORT_LABELS: Readonly<Record<DaypartKey, string>> = {
  early_morning: 'Early Morning',
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

export function clampPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(100, Math.max(0, val));
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('en-US');
}

export function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 100 || Number.isInteger(value)) {
    return Math.round(value).toLocaleString('en-US');
  }
  return value.toFixed(1);
}

export function formatDurationSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function formatSignedPct(val: number): string {
  if (!Number.isFinite(val)) return '0%';
  const normalized = Object.is(val, -0) ? 0 : val;
  if (normalized > 0) return `+${normalized}%`;
  return `${normalized}%`;
}

export function formatTzOffsetLabel(offsetMinutes: number): string {
  if (!Number.isFinite(offsetMinutes) || offsetMinutes === 0) return 'UTC';
  const clamped = Math.max(-720, Math.min(840, Math.round(offsetMinutes)));
  if (clamped === 0) return 'UTC';
  const sign = clamped > 0 ? '+' : '-';
  const abs = Math.abs(clamped);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

export function featureDisplayLabel(featureKey: string): string {
  const key = featureKey?.trim() ?? '';
  if (!key) return 'Unknown';
  const known = FEATURE_LABELS[key];
  if (known) return known;
  return key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function daypartShortLabel(key: DaypartKey): string {
  return DAYPART_SHORT_LABELS[key] ?? key;
}

export function pulseTone(status: LivePulseStatus): 'ok' | 'info' | 'warn' | 'err' {
  switch (status) {
    case 'quiet':
      return 'ok';
    case 'normal':
      return 'info';
    case 'busy':
      return 'warn';
    case 'peak':
      return 'err';
  }
}

export function pulseBadgeText(pulse: LivePulseSummary): string {
  if (pulse.safeToDeployNow || pulse.status === 'quiet') {
    return 'SAFE TO DEPLOY NOW';
  }
  if (pulse.status === 'normal') return 'NORMAL';
  if (pulse.status === 'busy') return 'BUSY';
  return 'PEAK';
}

export function pulseHeadline(status: LivePulseStatus): string {
  switch (status) {
    case 'quiet':
      return 'Quiet Window';
    case 'normal':
      return 'Normal Traffic';
    case 'busy':
      return 'Busy Window';
    case 'peak':
      return 'Peak Traffic — Hold Release';
  }
}

export function pulseComparisonText(pulse: LivePulseSummary): string {
  if (pulse.typicalActorsForSlot > 0) {
    const pct = Math.round(
      ((pulse.activeActorsLast15m - pulse.typicalActorsForSlot) /
        pulse.typicalActorsForSlot) *
        100,
    );
    if (pct < 0) return `${Math.abs(pct)}% below slot avg`;
    if (pct > 0) return `+${pct}% above slot avg`;
    return 'On slot avg';
  }
  if (pulse.activeActorsLast15m <= 0) {
    return 'No active traffic';
  }
  return 'Baseline building';
}

export function maintenanceRiskTone(risk: MaintenanceRisk): 'ok' | 'warn' | 'err' {
  if (risk === 'safe') return 'ok';
  if (risk === 'low') return 'warn';
  return 'err';
}

function isUtcSunday(dateIso: string): boolean {
  const parsed = new Date(`${dateIso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.getUTCDay() === 0;
}

function shortDateLabel(dateIso: string): string {
  if (typeof dateIso !== 'string' || dateIso.length < 10) return dateIso;
  return `${dateIso.slice(5, 7)}/${dateIso.slice(8, 10)}`;
}

export function buildTrendChartModel(series: DailyUsagePoint[]): TrendChartModel {
  const width = 760;
  const height = 200;
  const padL = 40;
  const padR = 12;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (!series || series.length === 0) {
    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      maxVal: 1,
      hasData: false,
      gridLines: [],
      bars: [],
      maPolylinePoints: '',
      xAxisLabels: [],
    };
  }

  let peak = 0;
  let hasData = false;
  for (const point of series) {
    const stacked =
      Math.max(0, point.returningActors) + Math.max(0, point.newActors);
    const candidate = Math.max(stacked, point.dau, point.ma7Dau);
    if (candidate > 0) hasData = true;
    if (candidate > peak) peak = candidate;
  }

  const maxVal = peak > 0 ? Math.max(1, Math.ceil(peak * 1.1)) : 4;
  const gridLines: TrendChartGridLine[] = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
    y: Number((padT + plotH * (1 - frac)).toFixed(1)),
    value: Math.round(maxVal * frac),
  }));

  const count = series.length;
  const step = plotW / count;
  const barW = Math.min(28, Math.max(4, step * 0.62));
  const tickStep = Math.max(1, Math.ceil(count / 6));

  const maCoords: string[] = [];
  const xAxisLabels: TrendChartAxisLabel[] = [];
  const bars: TrendChartBar[] = series.map((point, index) => {
    const ret = Math.max(0, point.returningActors);
    const neu = Math.max(0, point.newActors);
    const ma = Math.max(0, point.ma7Dau);
    const x = padL + index * step + (step - barW) / 2;
    const retHeight = (ret / maxVal) * plotH;
    const newHeight = (neu / maxVal) * plotH;
    const retY = padT + plotH - retHeight;
    const newY = retY - newHeight;
    const cx = x + barW / 2;
    const maY = padT + plotH - (ma / maxVal) * plotH;
    const isSunday = isUtcSunday(point.date);
    const shortLabel = shortDateLabel(point.date);

    maCoords.push(`${cx.toFixed(1)},${maY.toFixed(1)}`);

    const isLast = index === count - 1;
    const isTick = index === 0 || isLast || (index % tickStep === 0 && count - 1 - index >= tickStep * 0.5);
    if (isTick) {
      xAxisLabels.push({
        x: Number(cx.toFixed(1)),
        label: isSunday && count > 10 ? `Sun ${shortLabel}` : shortLabel,
      });
    }

    return {
      index,
      date: point.date,
      shortLabel,
      isSunday,
      dau: point.dau,
      returningActors: ret,
      newActors: neu,
      events: point.events,
      sessions: point.sessions,
      ma7Dau: point.ma7Dau,
      x: Number(x.toFixed(1)),
      width: Number(barW.toFixed(1)),
      retY: Number(retY.toFixed(1)),
      retHeight: Number(retHeight.toFixed(1)),
      newY: Number(newY.toFixed(1)),
      newHeight: Number(newHeight.toFixed(1)),
      cx: Number(cx.toFixed(1)),
      maY: Number(maY.toFixed(1)),
    };
  });

  return {
    width,
    height,
    padL,
    padR,
    padT,
    padB,
    maxVal,
    hasData,
    gridLines,
    bars,
    maPolylinePoints: maCoords.join(' '),
    xAxisLabels,
  };
}

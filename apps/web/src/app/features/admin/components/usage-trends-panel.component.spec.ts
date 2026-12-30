import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AdminTimeMode,
  DailyUsagePoint,
  LivePulseSummary,
  UsageTrendsResponse,
} from '../models/admin-analytics.model';
import {
  buildTrendChartModel,
  clampPct,
  daypartShortLabel,
  featureDisplayLabel,
  formatDurationSec,
  formatInt,
  formatSignedPct,
  formatStat,
  formatTzOffsetLabel,
  maintenanceRiskTone,
  pulseBadgeText,
  pulseComparisonText,
  pulseTone,
} from './usage-trends-chart.helper';
import { UsageTrendsPanelComponent } from './usage-trends-panel.component';

function buildDailySeries(count = 14): DailyUsagePoint[] {
  const start = new Date(Date.UTC(2026, 11, 1));
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date(start.getTime() + idx * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    const isSunday = d.getUTCDay() === 0;
    const dau = 600 + idx * 12 + (isSunday ? 200 : 0);
    const newActors = Math.round(dau * 0.15);
    const returningActors = dau - newActors;
    return {
      date: iso,
      dau,
      newActors,
      returningActors,
      events: dau * 4,
      sessions: Math.round(dau * 1.8),
      avgSessionSec: 522,
      ma7Dau: dau - 10,
      byPlatform: { android: Math.round(dau * 0.6), ios: Math.round(dau * 0.2), web: Math.round(dau * 0.2), desktop: 0 },
    };
  });
}

function buildMockTrends(overrides: Partial<UsageTrendsResponse> = {}): UsageTrendsResponse {
  return {
    days: 30,
    platform: 'android',
    tzOffsetMinutes: 330,
    timeBasis: 'ops',
    generatedAt: '2026-12-14T12:00:00.000Z',
    summary: {
      avgDau: 738,
      wau: 1640,
      mau: 2160,
      stickinessPct: 34.2,
      totalSessions: 48200,
      avgSessionSec: 522,
      sessionsPerUserPerDay: 2.4,
      dauTrendDeltaPct: 14.2,
      eventsTrendDeltaPct: 16.5,
      livePulse: {
        activeActorsLast15m: 14,
        typicalActorsForSlot: 28,
        status: 'quiet',
        dataStatus: 'observed',
        safeToDeployNow: false,
      },
    },
    dailySeries: buildDailySeries(14),
    maintenanceWindows: {
      recommended: [
        {
          rank: 1,
          dow: 3,
          startHour: 2,
          endHour: 4,
          utcLabel: 'Tue 20:30–22:30 UTC',
          localLabel: 'Wed 02:00–04:00 UTC+05:30',
          avgActiveActors: 9,
          pctOfDailyPeak: 1.2,
          risk: 'safe',
        },
        {
          rank: 2,
          dow: 2,
          startHour: 2,
          endHour: 4,
          utcLabel: 'Mon 20:30–22:30 UTC',
          localLabel: 'Tue 02:00–04:00 UTC+05:30',
          avgActiveActors: 12,
          pctOfDailyPeak: 1.6,
          risk: 'low',
        },
        {
          rank: 3,
          dow: 4,
          startHour: 23,
          endHour: 1,
          utcLabel: 'Thu 17:30–19:30 UTC',
          localLabel: 'Thu 23:00–01:00 UTC+05:30',
          avgActiveActors: 25,
          pctOfDailyPeak: 31,
          risk: 'moderate',
        },
      ],
      avoidPeaks: [
        {
          dow: 0,
          startHour: 7,
          endHour: 9,
          localLabel: 'Sun 07:00–09:00 UTC+05:30',
          avgActiveActors: 922,
          pctOfDailyPeak: 100,
        },
      ],
    },
    daypartBreakdown: [
      {
        key: 'early_morning',
        label: 'Early Morning (5–8 AM)',
        events: 2460,
        uniqueActors: 412,
        sharePct: 24.6,
        topFeatures: [
          { featureKey: 'bible_reader', label: 'Bible Reader', sharePct: 58 },
          { featureKey: 'words_feed', label: 'Daily Words', sharePct: 22 },
        ],
      },
      {
        key: 'morning',
        label: 'Morning (8 AM–12 PM)',
        events: 1920,
        uniqueActors: 356,
        sharePct: 19.2,
        topFeatures: [{ featureKey: 'audio_sermons', label: 'Audio Sermons', sharePct: 36 }],
      },
      {
        key: 'afternoon',
        label: 'Afternoon (12–5 PM)',
        events: 1480,
        uniqueActors: 288,
        sharePct: 14.8,
        topFeatures: [{ featureKey: 'books', label: 'Books', sharePct: 31 }],
      },
      {
        key: 'evening',
        label: 'Evening (5–9 PM)',
        events: 2940,
        uniqueActors: 528,
        sharePct: 29.4,
        topFeatures: [{ featureKey: 'video_player', label: 'Video Player', sharePct: 44 }],
      },
      {
        key: 'night',
        label: 'Night (9 PM–5 AM)',
        events: 1200,
        uniqueActors: 194,
        sharePct: 12.0,
        topFeatures: [{ featureKey: 'shorts', label: 'Shorts', sharePct: 41 }],
      },
    ],
    weekdayVsWeekend: {
      weekdayAvgDau: 684,
      saturdayAvgDau: 742,
      sundayAvgDau: 922,
      sundayLiftPct: 34.8,
      weekdayAvgEvents: 3200,
      weekendAvgEvents: 4400,
    },
    featureTrends: [
      {
        featureKey: 'bible_reader',
        label: 'Bible Reader',
        currentEvents: 2100,
        previousEvents: 1774,
        trendDeltaPct: 18.4,
        peakDaypart: 'early_morning',
        dailySparkline: [120, 140, 150],
      },
      {
        featureKey: 'video_player',
        label: 'Video Player',
        currentEvents: 1800,
        previousEvents: 1838,
        trendDeltaPct: -2.1,
        peakDaypart: 'evening',
        dailySparkline: [130, 125, 120],
      },
      {
        featureKey: 'shorts',
        label: 'Shorts',
        currentEvents: 900,
        previousEvents: 900,
        trendDeltaPct: 0,
        peakDaypart: 'night',
        dailySparkline: [60, 60, 60],
      },
    ],
    versionAdoption: [
      {
        appVersion: 'v2.4.0',
        platform: 'android',
        activeActors: 1180,
        sharePct: 54.6,
        events: 9400,
        firstSeenDate: '2026-12-01',
        lastSeenDate: '2026-12-14',
        trend7dPct: 31,
      },
      {
        appVersion: 'v2.2.x',
        platform: 'ios',
        activeActors: 66,
        sharePct: 3.1,
        events: 210,
        firstSeenDate: '2026-11-20',
        lastSeenDate: '2026-12-10',
        trend7dPct: -42,
      },
    ],
    sessionDepth: {
      durationBuckets: [
        { key: 'under_1m', label: '< 1 min', sessions: 1420, sharePct: 18.4 },
        { key: '1_to_5m', label: '1–5 min', sessions: 2640, sharePct: 34.2 },
        { key: '5_to_15m', label: '5–15 min', sessions: 2301, sharePct: 29.8 },
        { key: 'over_15m', label: '15+ min', sessions: 1359, sharePct: 17.6 },
      ],
      returnCadence: [
        { key: '1_day', label: '1 day/wk', actors: 583, sharePct: 27.0 },
        { key: '2_to_3_days', label: '2–3 days/wk', actors: 680, sharePct: 31.5 },
        { key: '4_to_6_days', label: '4–6 days/wk', actors: 536, sharePct: 24.8 },
        { key: 'daily', label: 'Daily (7/7)', actors: 361, sharePct: 16.7 },
      ],
    },
    ...overrides,
  };
}

describe('usage-trends-chart.helper', () => {
  it('formats numbers, durations, percentages, and timezone offsets cleanly', () => {
    expect(clampPct(Number.NaN)).toBe(0);
    expect(clampPct(130)).toBe(100);
    expect(clampPct(-5)).toBe(0);
    expect(clampPct(42.5)).toBe(42.5);

    expect(formatInt(Number.NaN)).toBe('0');
    expect(formatInt(1640.4)).toBe('1,640');
    expect(formatStat(Number.NaN)).toBe('0');
    expect(formatStat(14.25)).toBe('14.3');
    expect(formatStat(738)).toBe('738');

    expect(formatDurationSec(0)).toBe('0s');
    expect(formatDurationSec(Number.NaN)).toBe('0s');
    expect(formatDurationSec(45)).toBe('45s');
    expect(formatDurationSec(120)).toBe('2m');
    expect(formatDurationSec(522)).toBe('8m 42s');

    expect(formatSignedPct(Number.NaN)).toBe('0%');
    expect(formatSignedPct(-0)).toBe('0%');
    expect(formatSignedPct(14.2)).toBe('+14.2%');
    expect(formatSignedPct(-2.1)).toBe('-2.1%');

    expect(formatTzOffsetLabel(0)).toBe('UTC');
    expect(formatTzOffsetLabel(Number.NaN)).toBe('UTC');
    expect(formatTzOffsetLabel(330)).toBe('UTC+05:30');
    expect(formatTzOffsetLabel(-300)).toBe('UTC-05:00');
  });

  it('resolves feature labels, daypart labels, pulse tones, and maintenance risk tones', () => {
    expect(featureDisplayLabel('')).toBe('Unknown');
    expect(featureDisplayLabel('bible_reader')).toBe('Bible Reader');
    expect(featureDisplayLabel('custom_study_tool')).toBe('Custom Study Tool');

    expect(daypartShortLabel('early_morning')).toBe('Early Morning');
    expect(daypartShortLabel('evening')).toBe('Evening');

    const observed: LivePulseSummary = {
      activeActorsLast15m: 14,
      typicalActorsForSlot: 28,
      status: 'quiet',
      dataStatus: 'observed',
      safeToDeployNow: false,
    };
    expect(pulseTone(observed)).toBe('info');
    expect(pulseTone({ ...observed, status: 'normal' })).toBe('info');
    expect(pulseTone({ ...observed, status: 'busy' })).toBe('warn');
    expect(pulseTone({ ...observed, status: 'peak' })).toBe('err');
    expect(pulseTone({ ...observed, dataStatus: 'insufficient_data' })).toBe('muted');

    expect(pulseBadgeText(observed)).toBe('Low observed traffic');
    expect(pulseBadgeText({ ...observed, status: 'normal' })).toBe('Typical traffic');
    expect(pulseBadgeText({ ...observed, status: 'busy' })).toBe('Busy traffic');
    expect(pulseBadgeText({ ...observed, status: 'peak' })).toBe('Peak traffic');
    expect(pulseBadgeText({ ...observed, status: 'insufficient_data' })).toBe('Insufficient data');

    expect(pulseComparisonText(observed)).toBe('50% below the historical average');
    expect(pulseComparisonText({ ...observed, activeActorsLast15m: 42 })).toBe('50% above the historical average');
    expect(pulseComparisonText({ ...observed, activeActorsLast15m: 28 })).toBe('Near the historical 15-minute average');
    expect(pulseComparisonText({ ...observed, dataStatus: 'insufficient_data' })).toBeNull();
    expect(pulseComparisonText({ ...observed, typicalActorsForSlot: 0 })).toBeNull();

    expect(maintenanceRiskTone('safe')).toBe('ok');
    expect(maintenanceRiskTone('low')).toBe('warn');
    expect(maintenanceRiskTone('moderate')).toBe('err');
  });

  it('builds SVG chart geometry for empty and populated daily series', () => {
    const empty = buildTrendChartModel([]);
    expect(empty.hasData).toBe(false);
    expect(empty.bars.length).toBe(0);
    expect(empty.maPolylinePoints).toBe('');

    const series = buildDailySeries(14);
    const model = buildTrendChartModel(series);
    expect(model.hasData).toBe(true);
    expect(model.bars.length).toBe(14);
    expect(model.gridLines.length).toBe(5);
    expect(model.xAxisLabels.length).toBeGreaterThanOrEqual(2);
    expect(model.maPolylinePoints.split(' ').length).toBe(14);
    for (const bar of model.bars) {
      expect(bar.retHeight).toBeGreaterThan(0);
      expect(bar.newHeight).toBeGreaterThan(0);
      expect(bar.newY).toBeLessThanOrEqual(bar.retY);
    }
  });
});

describe('UsageTrendsPanelComponent', () => {
  let fixture: ComponentFixture<UsageTrendsPanelComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UsageTrendsPanelComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(UsageTrendsPanelComponent);
  });

  it('shows every active installation version, including low-adoption versions', () => {
    const data = buildMockTrends();
    data.versionAdoption = Array.from({ length: 10 }, (_, index) => ({
      ...data.versionAdoption[0],
      appVersion: `v1.${index}.0`,
      activeActors: 10 - index,
    }));
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.ut-version-row');
    expect(rows).toHaveLength(10);
    expect(rows[9].textContent).toContain('v1.9.0');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders loading and empty unavailable states gracefully', () => {
    fixture.componentRef.setInput('loading', true);
    fixture.componentRef.setInput('data', null);
    fixture.detectChanges();

    let el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Loading usage trends & release operations');
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.querySelectorAll('ca-skeleton').length).toBeGreaterThan(4);
    expect(el.querySelectorAll('ca-chip[data-time-mode] button.chip-main:disabled').length).toBe(3);

    fixture.componentRef.setInput('loading', false);
    fixture.componentRef.setInput('data', null);
    fixture.detectChanges();

    el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('ca-empty-state.ut-empty-card')).not.toBeNull();
    expect(el.textContent).toContain('Usage trends unavailable');
  });

  it('renders populated ops intelligence, SVG chart with tooltip, dayparts, versions, and cadence', () => {
    fixture.componentRef.setInput('data', buildMockTrends());
    fixture.componentRef.setInput('timeMode', 'ops');
    fixture.componentRef.setInput('localOffsetMinutes', 330);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';

    expect(text).toContain('Ops Time (UTC+05:30)');
    expect(el.querySelector('[data-testid="live-pulse-badge"]')?.textContent?.trim()).toBe('Low observed traffic');
    expect(text).toContain('14 active in the last 15 minutes');
    expect(text).toContain('50% below the historical average');

    expect(el.querySelectorAll('.ut-maint-card').length).toBe(3);
    expect(text).toContain('Wed 02:00–04:00 UTC+05:30');
    expect(text).toContain('Tue 20:30–22:30 UTC');
    expect(text).toContain('1.2% of peak');
    expect(text).toContain('Peak Windows to Avoid:');
    expect(text).toContain('Sun 07:00–09:00 UTC+05:30');

    expect(el.querySelectorAll('.ut-kpi-card').length).toBe(4);
    expect(text).toContain('738');
    expect(text).toContain('1,640');
    expect(text).toContain('7d · 30d: 2,160');
    expect(text).toContain('34.2%');
    expect(text).toContain('8m 42s');
    expect(text).toContain('2.4 sessions / user / day');

    expect(el.querySelectorAll('.ut-chart-col').length).toBe(14);
    expect(el.querySelector('.ut-ma-line')).not.toBeNull();

    // Hover a bar column to display tooltip
    const firstCol = el.querySelector('.ut-chart-col') as SVGGElement;
    firstCol.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const tooltip = el.querySelector('.ut-chart-tooltip') as HTMLElement;
    expect(tooltip).not.toBeNull();
    expect(tooltip.getAttribute('role')).toBe('status');
    expect(tooltip.getAttribute('aria-live')).toBe('polite');
    expect(tooltip.textContent).toContain('2026-12-01');
    expect(tooltip.textContent).toContain('Total DAU:');

    firstCol.dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    expect(el.querySelector('.ut-chart-tooltip')).toBeNull();

    expect(el.querySelectorAll('.ut-daypart-row').length).toBe(5);
    expect(text).toContain('Bible Reader 58%');
    expect(text).toContain('Sunday +34.8%');
    expect(text).toContain('684');
    expect(text).toContain('742');
    expect(text).toContain('922');

    expect(el.querySelectorAll('.ut-feature-trend-row').length).toBe(3);
    expect(el.querySelectorAll('.ut-version-row').length).toBe(2);
    expect(text).toContain('v2.4.0');
    expect(text).toContain('Android');
    expect(text).toContain('54.6%');
    expect(text).toContain('1,180 installs');
    expect(text).toContain('Latest version observed per active Android installation');
    expect(text).toContain('not seen in the preceding 30 days');
    expect(text).toContain('+31% 7d');

    expect(el.querySelectorAll('.ut-duration-row').length).toBe(4);
    expect(el.querySelectorAll('.ut-cadence-row').length).toBe(4);
    expect(text).toContain('Daily (7/7)');
  });

  it('emits timeModeChange when toggling time basis chips and updates subtitles', () => {
    const emitted: AdminTimeMode[] = [];
    fixture.componentInstance.timeModeChange.subscribe((m) => emitted.push(m));
    fixture.componentRef.setInput('data', buildMockTrends());
    fixture.componentRef.setInput('timeMode', 'ops');
    fixture.componentRef.setInput('localOffsetMinutes', 330);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const utcChipHost = el.querySelector('ca-chip[data-time-mode="utc"]') as HTMLElement;
    const utcChip = utcChipHost.querySelector('button.chip-main') as HTMLButtonElement;
    expect(utcChipHost).not.toBeNull();
    expect(utcChip.getAttribute('aria-pressed')).toBe('false');
    utcChip.click();

    fixture.componentRef.setInput('timeMode', 'utc');
    fixture.detectChanges();
    expect(el.textContent).toContain('UTC (UTC+00:00)');
    expect(utcChip.getAttribute('aria-pressed')).toBe('true');

    const userLocalChip = el.querySelector('ca-chip[data-time-mode="user_local"] button.chip-main') as HTMLButtonElement;
    userLocalChip.click();

    fixture.componentRef.setInput('timeMode', 'user_local');
    fixture.detectChanges();
    expect(el.textContent).toContain('In each user’s local clock');

    expect(emitted).toEqual(['utc', 'user_local']);
  });

  it('renders normal, busy, and peak live pulse states and handles empty sub-lists', () => {
    const emptyLists = buildMockTrends({
      summary: {
        avgDau: 0,
        wau: 0,
        mau: 0,
        stickinessPct: 5,
        totalSessions: 0,
        avgSessionSec: 0,
        sessionsPerUserPerDay: 0,
        dauTrendDeltaPct: -8.5,
        eventsTrendDeltaPct: 0,
        livePulse: {
          activeActorsLast15m: 90,
          typicalActorsForSlot: 40,
          status: 'peak',
          dataStatus: 'observed',
          safeToDeployNow: false,
        },
      },
      dailySeries: [],
      maintenanceWindows: { recommended: [], avoidPeaks: [] },
      daypartBreakdown: [],
      weekdayVsWeekend: {
        weekdayAvgDau: 0,
        saturdayAvgDau: 10,
        sundayAvgDau: 0,
        sundayLiftPct: -10,
        weekdayAvgEvents: 0,
        weekendAvgEvents: 0,
      },
      featureTrends: [],
      versionAdoption: [],
      sessionDepth: { durationBuckets: [], returnCadence: [] },
    });

    fixture.componentRef.setInput('data', emptyLists);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="live-pulse-badge"]')?.textContent?.trim()).toBe('Peak traffic');
    expect(el.querySelector('.ut-pulse-banner.tone-err')).not.toBeNull();
    expect(el.textContent).toContain('No quiet maintenance windows identified yet');
    expect(el.textContent).toContain('No daily series points recorded in this window.');
    expect(el.textContent).toContain('No daypart activity recorded yet.');
    expect(el.textContent).toContain('No feature momentum data yet.');
    expect(el.textContent).toContain('No app version telemetry recorded in this window.');
    expect(el.textContent).toContain('No session duration data recorded.');
    expect(el.textContent).toContain('No weekly cadence data recorded.');
    expect(el.textContent).toContain('Early');

    // Busy and Normal pulse variants
    fixture.componentRef.setInput(
      'data',
      buildMockTrends({
        summary: {
          ...buildMockTrends().summary,
          stickinessPct: 15,
          dauTrendDeltaPct: 0,
          livePulse: {
            activeActorsLast15m: 38,
            typicalActorsForSlot: 25,
            status: 'busy',
            dataStatus: 'observed',
            safeToDeployNow: false,
          },
        },
      }),
    );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="live-pulse-badge"]')?.textContent?.trim()).toBe('Busy traffic');
    expect(el.querySelector('.ut-pulse-banner.tone-warn')).not.toBeNull();
    expect(el.textContent).toContain('Growing');

    fixture.componentRef.setInput(
      'data',
      buildMockTrends({
        summary: {
          ...buildMockTrends().summary,
          livePulse: {
            activeActorsLast15m: 25,
            typicalActorsForSlot: 25,
            status: 'normal',
            dataStatus: 'observed',
            safeToDeployNow: false,
          },
        },
      }),
    );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="live-pulse-badge"]')?.textContent?.trim()).toBe('Typical traffic');
    expect(el.querySelector('.ut-pulse-banner.tone-info')).not.toBeNull();
  });
  it('does not treat missing or lagging telemetry as deployment advice', () => {
    const data = buildMockTrends();
    for (const dataStatus of [undefined, 'insufficient_data'] as const) {
      fixture.componentRef.setInput('data', {
        ...data,
        summary: {
          ...data.summary,
          livePulse: {
            activeActorsLast15m: 0,
            typicalActorsForSlot: 12,
            status: 'quiet',
            safeToDeployNow: true,
            dataStatus,
          },
        },
      });
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="live-pulse-badge"]')?.textContent?.trim()).toBe('Insufficient data');
      expect(el.textContent).toContain('Recent Android traffic cannot be estimated reliably.');
      expect(el.textContent).not.toContain('0 active in the last 15 minutes');
      expect(el.textContent).not.toContain('SAFE TO DEPLOY');
    }
  });

  it('renders a single empty state card when data is non-null with all-zero stats and empty collections', () => {
    fixture.componentRef.setInput(
      'data',
      buildMockTrends({
        summary: {
          avgDau: 0,
          wau: 0,
          mau: 0,
          stickinessPct: 0,
          totalSessions: 0,
          avgSessionSec: 0,
          sessionsPerUserPerDay: 0,
          dauTrendDeltaPct: 0,
          eventsTrendDeltaPct: 0,
          livePulse: {
            activeActorsLast15m: 0,
            typicalActorsForSlot: 0,
            status: 'insufficient_data',
            dataStatus: 'insufficient_data',
            safeToDeployNow: false,
          },
        },
        dailySeries: [],
        maintenanceWindows: { recommended: [], avoidPeaks: [] },
        daypartBreakdown: [],
        featureTrends: [],
        versionAdoption: [],
        sessionDepth: { durationBuckets: [], returnCadence: [] },
      }),
    );
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.isTrendsEmpty()).toBe(true);
    expect(el.querySelectorAll('ca-empty-state.ut-empty-card').length).toBe(1);
    expect(el.textContent).toContain('No usage trend data yet');
    expect(el.querySelectorAll('.ut-panel').length).toBe(0);
  });

  it('supports accessible SVG title, keyboard chart bar navigation, and progressbar roles', () => {
    fixture.componentRef.setInput('data', buildMockTrends());
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('svg.ut-trend-svg title')?.textContent).toContain('Daily active users');

    const progressBars = el.querySelectorAll('.ut-bar-track[role="progressbar"]');
    expect(progressBars.length).toBeGreaterThan(0);
    expect(progressBars[0].getAttribute('aria-valuemin')).toBe('0');
    expect(progressBars[0].getAttribute('aria-valuemax')).toBe('100');

    const cols = el.querySelectorAll<SVGGElement>('.ut-chart-col');
    expect(cols.length).toBe(14);
    cols[0].focus();
    cols[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.hoveredBarIndex()).toBe(1);

    cols[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.hoveredBarIndex()).toBe(13);

    cols[13].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.hoveredBarIndex()).toBe(0);
  });

});

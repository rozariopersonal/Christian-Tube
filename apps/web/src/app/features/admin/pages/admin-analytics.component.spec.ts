import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  ActivityGridCell,
  ActivityGridResponse,
  AiSearchQualityResponse,
  HeatmapResponse,
  HiddenGemsResponse,
  SettingsHeatmapResponse,
  UsageTrendsResponse,
} from '../models/admin-analytics.model';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { AdminAnalyticsComponent } from './admin-analytics.component';

function buildGridCells(): ActivityGridCell[] {
  const cells: ActivityGridCell[] = [];
  for (let dow = 0; dow < 7; dow += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      cells.push({
        dow,
        hour,
        events: dow === 1 && hour === 14 ? 42 : (dow + hour) % 5,
        uniqueActors: dow === 1 && hour === 14 ? 12 : 1,
      });
    }
  }
  return cells;
}

const MOCK_HEATMAP: HeatmapResponse = {
  days: 30,
  platform: 'android',
  generatedAt: '2026-12-14T00:00:00.000Z',
  totalActiveActors: 248,
  totalEvents: 5420,
  avgSessionDwellSec: 95,
  features: [
    {
      featureKey: 'bible',
      label: 'Bible Reader',
      activeActors: 190,
      adoptionPct: 76.6,
      totalEvents: 2100,
      eventsPerUser: 11.1,
      avgDwellSec: 180,
      repeat7dPct: 68.4,
      hiddenGemScore: 14.2,
      trendDeltaPct: 12.5,
    },
    {
      featureKey: 'cross_refs',
      label: 'Cross References',
      activeActors: 42,
      adoptionPct: 16.9,
      totalEvents: 610,
      eventsPerUser: 14.5,
      avgDwellSec: 140,
      repeat7dPct: 61.9,
      hiddenGemScore: 64.8,
      trendDeltaPct: -4.2,
    },
  ],
  nudgeSummary: {
    totalShown: 320,
    totalClicked: 96,
    totalDismissed: 48,
    totalConverted: 45,
    ctrPct: 30,
    treatmentConversionPct: 14.1,
    holdoutConversionPct: 9.4,
    liftPct: 4.7,
  },
};

const MOCK_USAGE_TRENDS: UsageTrendsResponse = {
  days: 30,
  platform: 'android',
  tzOffsetMinutes: 330,
  timeBasis: 'ops',
  generatedAt: '2026-12-14T00:00:00.000Z',
  summary: {
    avgDau: 120,
    wau: 420,
    mau: 980,
    stickinessPct: 12.2,
    totalSessions: 2400,
    avgSessionSec: 420,
    sessionsPerUserPerDay: 1.4,
    dauTrendDeltaPct: 4.7,
    eventsTrendDeltaPct: 6.1,
    livePulse: {
      activeActorsLast15m: 3,
      typicalActorsForSlot: 5,
      status: 'normal',
      safeToDeployNow: true,
    },
  },
  dailySeries: [],
  maintenanceWindows: { recommended: [], avoidPeaks: [] },
  daypartBreakdown: [],
  weekdayVsWeekend: {
    weekdayAvgDau: 120,
    saturdayAvgDau: 130,
    sundayAvgDau: 140,
    sundayLiftPct: 16.7,
    weekdayAvgEvents: 400,
    weekendAvgEvents: 450,
  },
  featureTrends: [],
  versionAdoption: [],
  sessionDepth: { durationBuckets: [], returnCadence: [] },
};

const MOCK_SETTINGS: SettingsHeatmapResponse = {
  days: 30,
  platform: 'android',
  generatedAt: '2026-12-14T00:00:00.000Z',
  settings: [
    {
      settingKey: 'themeMode',
      defaultValue: 'system',
      uniqueChangers: 80,
      totalChanges: 140,
      nonDefaultPct: 62.5,
      toggleChurnPct: 31.3,
      distribution: [
        { value: 'dark', count: 44, pct: 55, isDefault: false },
        { value: 'system', count: 30, pct: 37.5, isDefault: true },
        { value: 'light', count: 6, pct: 7.5, isDefault: false },
      ],
    },
  ],
};

const MOCK_GRID: ActivityGridResponse = {
  days: 30,
  platform: 'android',
  generatedAt: '2026-12-14T00:00:00.000Z',
  maxEvents: 42,
  cells: buildGridCells(),
};

const MOCK_GEMS: HiddenGemsResponse = {
  days: 30,
  platform: 'android',
  generatedAt: '2026-12-14T00:00:00.000Z',
  totalActiveActors: 248,
  gems: [MOCK_HEATMAP.features[1]],
};

const MOCK_AI_SEARCH_QUALITY: AiSearchQualityResponse = {
  days: 30,
  platform: 'android',
  generatedAt: '2026-12-14T00:00:00.000Z',
  vectorSearch: {
    totalSearches: 14820,
    zeroResultCount: 771,
    zeroResultRatePct: 5.2,
    degradedCount: 59,
    degradedRatePct: 0.4,
    cacheHitRatePct: 34.6,
    avgLatencyMs: 148,
    p50LatencyMs: 112,
    p95LatencyMs: 340,
    avgTopScore: 0.84,
    totalResultClicks: 9188,
    ctrPct: 62,
    avgClickedRank: 1.7,
    reformulationCount: 1689,
    reformulationRatePct: 11.4,
    bySource: [
      {
        source: 'video_vector',
        label: 'Video Search',
        namespace: 'videos',
        searches: 6940,
        zeroResultCount: 285,
        zeroResultRatePct: 4.1,
        degradedCount: 14,
        degradedRatePct: 0.2,
        avgLatencyMs: 132,
        avgTopScore: 0.86,
      },
      {
        source: 'bible_search',
        label: 'Bible Search',
        namespace: 'default + windows',
        searches: 4610,
        zeroResultCount: 175,
        zeroResultRatePct: 3.8,
        degradedCount: 14,
        degradedRatePct: 0.3,
        avgLatencyMs: 118,
        avgTopScore: 0.87,
      },
      {
        source: 'sermon_moments',
        label: 'Sermon Moments (Mobile)',
        namespace: 'video-chunks',
        searches: 3270,
        zeroResultCount: 311,
        zeroResultRatePct: 9.5,
        degradedCount: 29,
        degradedRatePct: 0.9,
        avgLatencyMs: 224,
        avgTopScore: 0.78,
      },
    ],
  },
  llmCalls: {
    totalCalls: 3270,
    successRatePct: 97.4,
    cacheHitRatePct: 28.5,
    fallbackRatePct: 3.1,
    errorRatePct: 2.6,
    avgLatencyMs: 540,
    p50LatencyMs: 460,
    p95LatencyMs: 1180,
    totalPromptTokens: 412800,
    totalCompletionTokens: 138400,
    totalTokens: 551200,
    queryChangedRatePct: 78.4,
    byModel: [
      {
        model: 'gemini-2.5-flash-lite',
        calls: 3085,
        successCount: 3026,
        successRatePct: 98.1,
        avgLatencyMs: 510,
        p95LatencyMs: 1090,
        totalTokens: 514200,
      },
      {
        model: 'gemini-3.5-flash-lite',
        calls: 142,
        successCount: 129,
        successRatePct: 90.8,
        avgLatencyMs: 790,
        p95LatencyMs: 1640,
        totalTokens: 27400,
      },
      {
        model: 'gemini-2.5-flash',
        calls: 43,
        successCount: 41,
        successRatePct: 95.3,
        avgLatencyMs: 1120,
        p95LatencyMs: 2150,
        totalTokens: 9600,
      },
    ],
  },
};

function flushAllFive(
  httpMock: HttpTestingController,
  expectedDays: number,
  expectedPlatform: string,
  options?: {
    heatmap?: HeatmapResponse;
    ai?: AiSearchQualityResponse | 'error';
  },
): void {
  const usageTrendsReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/usage-trends') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );
  const heatmapReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/heatmap') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );
  const settingsReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/settings') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );
  const gridReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/activity-grid') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );
  const gemsReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/hidden-gems') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );
  const aiReq = httpMock.expectOne(
    (req) =>
      req.method === 'GET' &&
      req.url.endsWith('/api/admin/analytics/ai-search-quality') &&
      req.params.get('days') === String(expectedDays) &&
      req.params.get('platform') === expectedPlatform,
  );

  const heatmapPayload = options?.heatmap ?? MOCK_HEATMAP;
  usageTrendsReq.flush({ ...MOCK_USAGE_TRENDS, days: expectedDays, platform: expectedPlatform });
  heatmapReq.flush({ ...heatmapPayload, days: expectedDays, platform: expectedPlatform });
  settingsReq.flush({ ...MOCK_SETTINGS, days: expectedDays, platform: expectedPlatform });
  gridReq.flush({ ...MOCK_GRID, days: expectedDays, platform: expectedPlatform });
  gemsReq.flush({ ...MOCK_GEMS, days: expectedDays, platform: expectedPlatform });

  if (options?.ai === 'error') {
    aiReq.flush({ message: 'AI metrics unavailable' }, { status: 500, statusText: 'Server Error' });
  } else {
    const aiPayload = options?.ai ?? MOCK_AI_SEARCH_QUALITY;
    aiReq.flush({ ...aiPayload, days: expectedDays, platform: expectedPlatform });
  }
}

describe('AdminAnalyticsComponent', () => {
  let fixture: ComponentFixture<AdminAnalyticsComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminAnalyticsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminAnalyticsComponent);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('loads all 6 endpoints with days=30&platform=android and renders KPIs, trends, table, gems, settings, 168 activity cells, and AI & Search Quality', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';

    expect(el.querySelectorAll('.kpi-card').length).toBe(5);
    expect(text).toContain('248');
    expect(text).toContain('5420');
    expect(text).toContain('+4.7%');

    expect(el.querySelectorAll('.feature-row').length).toBe(2);
    expect(text).toContain('Bible Reader');
    expect(text).toContain('Cross References');

    expect(el.querySelectorAll('.gem-card').length).toBe(1);
    expect(text).toContain('Gem 64.8');

    expect(el.querySelectorAll('.setting-row').length).toBe(1);
    expect(text).toContain('themeMode');
    expect(text).toContain('62.5%');
    expect(el.querySelector('.churn-badge.churn-warn')?.textContent).toContain('31.3% churn');

    expect(el.querySelectorAll('.activity-cell').length).toBe(168);

    const aiPanel = el.querySelector('.ai-quality-panel') as HTMLElement;
    expect(aiPanel).not.toBeNull();
    const aiText = aiPanel.textContent ?? '';
    expect(aiText).toContain('AI & Search Quality');
    expect(aiPanel.querySelector('.ai-window-pill')?.textContent?.trim()).toBe('30d · Android');
    expect(aiText).toContain('112ms / 340ms');
    expect(aiText).toContain('34.6%');

    expect(aiPanel.querySelectorAll('.ai-kpi-card').length).toBe(6);
    expect(aiText).toContain('5.2%');
    expect(aiText).toContain('771 / 14,820');
    expect(aiText).toContain('62%');
    expect(aiText).toContain('Avg click rank #1.7');
    expect(aiText).toContain('11.4%');
    expect(aiText).toContain('1,689 retries <30s');
    expect(aiText).toContain('1180ms');
    expect(aiText).toContain('p50 460ms · avg 540ms');
    expect(aiText).toContain('2.6%');
    expect(aiText).toContain('Fallback 3.1%');
    expect(aiText).toContain('551.2K');
    expect(aiText).toContain('Cache 28.5% · Enriched 78.4%');

    expect(aiPanel.querySelectorAll('.vector-source-row').length).toBe(3);
    expect(aiText).toContain('Avg score 0.84');
    expect(aiText).toContain('Video Search');
    expect(aiText).toContain('videos');
    expect(aiText).toContain('6,940');
    expect(aiText).toContain('Sermon Moments (Mobile)');
    expect(aiText).toContain('video-chunks');
    expect(aiText).toContain('0.86');
    expect(aiText).toContain('0.78');

    expect(aiPanel.querySelectorAll('.llm-model-row').length).toBe(3);
    expect(aiText).toContain('3,270 calls · 97.4% ok');
    expect(aiText).toContain('gemini-2.5-flash-lite');
    expect(aiText).toContain('3,085');
    expect(aiText).toContain('510 / 1090ms');
    expect(aiText).toContain('514.2K');
    expect(aiText).toContain('27.4K');
    expect(aiText).toContain('9.6K');
  });

  it('renders high-friction tone badges, M/sub-K token formatting, and null rank/score fallbacks', () => {
    const alertAi: AiSearchQualityResponse = {
      days: 7,
      platform: 'android',
      generatedAt: '2026-12-14T00:00:00.000Z',
      vectorSearch: {
        totalSearches: 2410,
        zeroResultCount: 549,
        zeroResultRatePct: 22.8,
        degradedCount: 212,
        degradedRatePct: 8.8,
        cacheHitRatePct: 14.2,
        avgLatencyMs: 412,
        p50LatencyMs: 290,
        p95LatencyMs: 1240,
        avgTopScore: null,
        totalResultClicks: 0,
        ctrPct: 0,
        avgClickedRank: null,
        reformulationCount: 694,
        reformulationRatePct: 28.8,
        bySource: [
          {
            source: 'sermon_moments',
            label: 'Sermon Moments (Mobile)',
            namespace: 'video-chunks',
            searches: 1180,
            zeroResultCount: 371,
            zeroResultRatePct: 31.4,
            degradedCount: 143,
            degradedRatePct: 12.1,
            avgLatencyMs: 540,
            avgTopScore: 0.61,
          },
          {
            source: 'video_vector',
            label: 'Video Search',
            namespace: 'videos',
            searches: 790,
            zeroResultCount: 120,
            zeroResultRatePct: 15.2,
            degradedCount: 24,
            degradedRatePct: 3.0,
            avgLatencyMs: 310,
            avgTopScore: null,
          },
        ],
      },
      llmCalls: {
        totalCalls: 1180,
        successRatePct: 84.2,
        cacheHitRatePct: 11,
        fallbackRatePct: 18.6,
        errorRatePct: 15.8,
        avgLatencyMs: 1420,
        p50LatencyMs: 1180,
        p95LatencyMs: 3180,
        totalPromptTokens: 950000,
        totalCompletionTokens: 300000,
        totalTokens: 1250000,
        queryChangedRatePct: 61.2,
        byModel: [
          {
            model: 'gemini-2.5-flash-lite',
            calls: 960,
            successCount: 786,
            successRatePct: 81.9,
            avgLatencyMs: 1380,
            p95LatencyMs: 3250,
            totalTokens: 1249580,
          },
          {
            model: 'gemini-2.5-flash',
            calls: 10,
            successCount: 9,
            successRatePct: 90,
            avgLatencyMs: 900,
            p95LatencyMs: 1500,
            totalTokens: 420,
          },
        ],
      },
    };

    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android', { ai: alertAi });
    fixture.detectChanges();

    const aiPanel = fixture.nativeElement.querySelector('.ai-quality-panel') as HTMLElement;
    const text = aiPanel.textContent ?? '';

    expect(text).toContain('1.25M');
    expect(text).toContain('420');
    expect(text).toContain('Avg click rank —');
    expect(text).toContain('Avg score —');

    const kpiValues = Array.from(aiPanel.querySelectorAll('.ai-kpi-val')).map((el) => el.className);
    expect(kpiValues[0]).toContain('tone-err');
    expect(kpiValues[2]).toContain('tone-err');
    expect(kpiValues[4]).toContain('tone-err');

    const firstSourceBadges = aiPanel.querySelectorAll('.vector-source-row')[0].querySelectorAll('.tone-badge');
    expect(firstSourceBadges[0].className).toContain('tone-err');
    expect(firstSourceBadges[1].className).toContain('tone-err');
    expect(aiPanel.querySelector('.vector-source-row .score-fill')?.className).toContain('tone-err');

    const secondSourceBadges = aiPanel.querySelectorAll('.vector-source-row')[1].querySelectorAll('.tone-badge');
    expect(secondSourceBadges[1].className).toContain('tone-warn');
    expect(aiPanel.querySelectorAll('.vector-source-row')[1].textContent).toContain('—');

    const modelRows = aiPanel.querySelectorAll('.llm-model-row');
    expect(modelRows[0].querySelector('.tone-badge')?.className).toContain('tone-err');
    expect(modelRows[1].querySelector('.tone-badge')?.className).toContain('tone-warn');
  });

  it('renders graceful empty state when totalSearches === 0 and totalCalls === 0', () => {
    const emptyAi: AiSearchQualityResponse = {
      days: 7,
      platform: 'ios',
      generatedAt: '2026-12-14T00:00:00.000Z',
      vectorSearch: {
        ...MOCK_AI_SEARCH_QUALITY.vectorSearch,
        totalSearches: 0,
        zeroResultCount: 0,
        zeroResultRatePct: 0,
        bySource: [],
      },
      llmCalls: {
        ...MOCK_AI_SEARCH_QUALITY.llmCalls,
        totalCalls: 0,
        totalTokens: 0,
        byModel: [],
      },
    };

    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android', { ai: emptyAi });
    fixture.detectChanges();

    const aiPanel = fixture.nativeElement.querySelector('.ai-quality-panel') as HTMLElement;
    expect(aiPanel).not.toBeNull();
    expect(aiPanel.querySelector('.ai-empty')).not.toBeNull();
    expect(aiPanel.textContent).toContain('No AI or vector search events in this window');
    expect(aiPanel.querySelectorAll('.ai-kpi-card').length).toBe(0);
    expect(aiPanel.querySelectorAll('.vector-source-row').length).toBe(0);
    expect(aiPanel.querySelectorAll('.llm-model-row').length).toBe(0);
  });

  it('degrades aiSearchQuality to null gracefully when /api/admin/analytics/ai-search-quality fails', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android', { ai: 'error' });
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.analytics.aiSearchQuality()).toBeNull();
    expect(comp.analytics.error()).toBeNull();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.kpi-card').length).toBe(5);
    expect(el.querySelector('.ai-quality-panel')).toBeNull();
  });

  it('handles partial empty breakdown tables and helper edge cases', () => {
    const partialAi: AiSearchQualityResponse = {
      ...MOCK_AI_SEARCH_QUALITY,
      vectorSearch: {
        ...MOCK_AI_SEARCH_QUALITY.vectorSearch,
        totalSearches: 5,
        bySource: [],
      },
      llmCalls: {
        ...MOCK_AI_SEARCH_QUALITY.llmCalls,
        totalCalls: 0,
        totalTokens: 0,
        byModel: [],
      },
    };
    const emptyHeatmap: HeatmapResponse = {
      ...MOCK_HEATMAP,
      totalEvents: 0,
      features: [],
    };

    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android', { heatmap: emptyHeatmap, ai: partialAi });
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.isEmpty()).toBe(false);
    expect(comp.platformLabel('backend')).toBe('Backend');
    expect(comp.platformLabel('desktop')).toBe('Desktop');
    expect(comp.platformLabel('unknown')).toBe('unknown');
    expect(comp.formatTokens(0)).toBe('0');
    expect(comp.formatInt(Number.NaN)).toBe('0');
    expect(comp.clampPct(Number.NaN)).toBe(0);

    const aiPanel = fixture.nativeElement.querySelector('.ai-quality-panel') as HTMLElement;
    expect(aiPanel.textContent).toContain('No vector search sources recorded.');
    expect(aiPanel.textContent).toContain('No LLM model calls recorded.');
  });

  it('re-fetches all 5 endpoints with days=7 and platform=android when the time window changes', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const btn7d = el.querySelector('ca-chip[data-days="7"] button.chip-main') as HTMLButtonElement;
    btn7d.click();
    flushAllFive(httpMock, 7, 'android');
    fixture.detectChanges();

    expect(el.querySelector('button[data-platform]')).toBeNull();
    expect(el.querySelector('h1')?.textContent).toBe('Android Analytics');
    expect(btn7d.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('ca-chip[data-days="30"] button.chip-main')?.getAttribute('aria-pressed')).toBe('false');

    expect(fixture.componentInstance.analytics.days()).toBe(7);
    expect(fixture.componentInstance.analytics.platform()).toBe('android');
  });

  it('calls POST /api/admin/analytics/rollup and reloads all 5 endpoints when Run Rollup is clicked', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rollupBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Run Rollup'),
    ) as HTMLButtonElement;
    rollupBtn.click();

    const postReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url.endsWith('/api/admin/analytics/rollup'),
    );
    expect(postReq.request.body).toEqual({ days: 30 });
    postReq.flush({ daysProcessed: 30, rowsUpserted: 12 });

    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    expect(fixture.componentInstance.analytics.isRollingUp()).toBe(false);
    const toast = TestBed.inject(CaToastService);
    expect(toast.toasts().some((t) => t.tone === 'success' && t.message === 'Rollup complete: 30 days, 12 rows updated')).toBe(true);
  });

  it('shows an error toast when Run Rollup fails', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rollupBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Run Rollup'),
    ) as HTMLButtonElement;
    rollupBtn.click();

    const postReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url.endsWith('/api/admin/analytics/rollup'),
    );
    postReq.flush({ message: 'Rollup failed' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(fixture.componentInstance.analytics.isRollingUp()).toBe(false);
    const toast = TestBed.inject(CaToastService);
    expect(toast.toasts().some((t) => t.tone === 'error' && t.message.includes('Rollup failed'))).toBe(true);
  });

  it('includes video_feed, bible_study, words_feed, and sermon_rag in activity grid feature filters', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('.grid-select button[role="combobox"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    const optionValues = fixture.componentInstance.activityFeatureOptions.map((opt) => opt.value);
    expect(optionValues).toContain('video_feed');
    expect(optionValues).toContain('bible_study');
    expect(optionValues).toContain('words_feed');
    expect(optionValues).toContain('sermon_rag');
  });

  it('sorts feature rows when clicking column headers and updates hover readout on activity cells', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const gemSortBtn = Array.from(el.querySelectorAll('.sort-btn')).find((b) =>
      b.textContent?.includes('Gem Score'),
    ) as HTMLButtonElement;
    gemSortBtn.click();
    fixture.detectChanges();

    const firstRowName = el.querySelector('.feature-row .feature-name')?.textContent?.trim();
    expect(firstRowName).toBe('Cross References');

    const cells = el.querySelectorAll('.activity-cell');
    const mon14Cell = cells[1 * 24 + 14] as HTMLButtonElement;
    mon14Cell.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();

    const readout = el.querySelector('.hover-readout')?.textContent ?? '';
    expect(readout).toContain('Mon');
    expect(readout).toContain('14:00 UTC');
    expect(readout).toContain('42 events');
    expect(readout).toContain('12 actors');
  });
  it('uses one tab stop in the activity grid and supports keyboard and touch inspection', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const cells = el.querySelectorAll<HTMLButtonElement>('.activity-cell');
    expect(el.querySelectorAll('.activity-cell[tabindex="0"]').length).toBe(1);
    cells[0].focus();
    const press = (cell: HTMLButtonElement, key: string) => {
      cell.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    press(cells[0], 'ArrowLeft');
    expect(document.activeElement).toBe(cells[0]);
    press(cells[0], 'ArrowRight');
    expect(document.activeElement).toBe(cells[1]);
    press(cells[1], 'ArrowDown');
    expect(document.activeElement).toBe(cells[25]);
    press(cells[25], 'End');
    expect(document.activeElement).toBe(cells[47]);
    press(cells[47], 'Home');
    expect(document.activeElement).toBe(cells[24]);
    press(cells[24], 'ArrowUp');
    expect(document.activeElement).toBe(cells[0]);

    cells[38].click();
    fixture.detectChanges();
    expect(cells[38].tabIndex).toBe(0);
    expect(el.querySelector('.hover-readout')?.textContent).toContain('42 events');
  });

  it('renders admin console navigation links including /admin/users and updated timestamp', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const nav = el.querySelector('nav.console-nav');
    expect(nav).not.toBeNull();
    expect(nav?.getAttribute('aria-label')).toBe('Admin console navigation');

    const analyticsLink = nav?.querySelector('a[href="/admin/analytics"]') as HTMLAnchorElement | null;
    const usersLink = nav?.querySelector('a[href="/admin/users"]') as HTMLAnchorElement | null;
    expect(analyticsLink?.getAttribute('aria-current')).toBe('page');
    expect(usersLink?.textContent).toContain('Users');
    expect(el.querySelector('.updated-meta')?.textContent).toContain('00:00 UTC');
  });

  it('renders structured loading skeleton before data arrives and disables window chips', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const skeleton = el.querySelector('.analytics-skeleton[aria-busy="true"]');
    expect(skeleton).not.toBeNull();
    expect(skeleton?.querySelectorAll('ca-skeleton').length).toBeGreaterThan(5);
    expect(el.querySelectorAll('ca-chip[data-days] button.chip-main:disabled').length).toBe(4);

    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    expect(el.querySelector('.analytics-skeleton')).toBeNull();
    expect(el.querySelectorAll('ca-chip[data-days] button.chip-main:disabled').length).toBe(0);
  });

  it('shows refresh progress bar and preserves stale data when a refresh fails with retry and dismiss', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const btn7d = el.querySelector('ca-chip[data-days="7"] button.chip-main') as HTMLButtonElement;
    btn7d.click();
    fixture.detectChanges();

    expect(el.querySelector('.refresh-progress[role="status"] ca-progress')).not.toBeNull();

    const heatmapReq = httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/heatmap'));
    httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/settings'));
    httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/activity-grid'));
    httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/hidden-gems'));
    httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/ai-search-quality'));
    httpMock.expectOne((req) => req.url.endsWith('/api/admin/analytics/usage-trends'));

    heatmapReq.flush({ message: 'Upstream timeout' }, { status: 504, statusText: 'Gateway Timeout' });
    fixture.detectChanges();

    const alert = el.querySelector('.error-card[role="alert"]') as HTMLElement;
    expect(alert).not.toBeNull();
    expect(alert.textContent).toContain('Could not refresh analytics');
    expect(alert.textContent).toContain('Upstream timeout');
    // Stale dashboard data remains visible
    expect(el.querySelectorAll('.kpi-card').length).toBe(5);

    const dismissBtn = el.querySelector('[data-testid="dismiss-error-btn"] button') as HTMLButtonElement;
    dismissBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('.error-card')).toBeNull();
  });

  it('exposes accessible table aria-sort, scope, captions, progressbar roles, and grid grouping', () => {
    fixture.detectChanges();
    flushAllFive(httpMock, 30, 'android');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const heatmapTable = el.querySelector('table.heatmap-table') as HTMLTableElement;
    expect(heatmapTable.querySelector('caption.sr-only')).not.toBeNull();
    const headers = Array.from(heatmapTable.querySelectorAll('thead th'));
    expect(headers.every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    expect(headers[1].getAttribute('aria-sort')).toBe('descending');

    const adoptionBtn = headers[1].querySelector('button.sort-btn') as HTMLButtonElement;
    adoptionBtn.click();
    fixture.detectChanges();
    expect(headers[1].getAttribute('aria-sort')).toBe('ascending');

    const progressBars = el.querySelectorAll('[role="progressbar"]');
    expect(progressBars.length).toBeGreaterThanOrEqual(4);
    expect(el.querySelector('.activity-grid')?.getAttribute('role')).toBe('group');
    expect(el.querySelector('.activity-grid')?.getAttribute('aria-label')).toContain('7 by 24');
  });

});

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  ActivityGridCell,
  ActivityGridResponse,
  HeatmapResponse,
  HiddenGemsResponse,
  SettingsHeatmapResponse,
} from '../models/admin-analytics.model';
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
  platform: 'all',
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

const MOCK_SETTINGS: SettingsHeatmapResponse = {
  days: 30,
  platform: 'all',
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
  platform: 'all',
  generatedAt: '2026-12-14T00:00:00.000Z',
  maxEvents: 42,
  cells: buildGridCells(),
};

const MOCK_GEMS: HiddenGemsResponse = {
  days: 30,
  platform: 'all',
  generatedAt: '2026-12-14T00:00:00.000Z',
  totalActiveActors: 248,
  gems: [MOCK_HEATMAP.features[1]],
};

function flushAllFour(
  httpMock: HttpTestingController,
  expectedDays: number,
  expectedPlatform: string,
): void {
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

  heatmapReq.flush({ ...MOCK_HEATMAP, days: expectedDays, platform: expectedPlatform });
  settingsReq.flush({ ...MOCK_SETTINGS, days: expectedDays, platform: expectedPlatform });
  gridReq.flush({ ...MOCK_GRID, days: expectedDays, platform: expectedPlatform });
  gemsReq.flush({ ...MOCK_GEMS, days: expectedDays, platform: expectedPlatform });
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

  it('loads all 4 endpoints with days=30&platform=all and renders KPIs, table, gems, settings, and 168 activity cells', () => {
    fixture.detectChanges();
    flushAllFour(httpMock, 30, 'all');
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
  });

  it('re-fetches all 4 endpoints with days=7 and platform=android when filter pills are clicked', () => {
    fixture.detectChanges();
    flushAllFour(httpMock, 30, 'all');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const btn7d = el.querySelector('button[data-days="7"]') as HTMLButtonElement;
    btn7d.click();
    flushAllFour(httpMock, 7, 'all');
    fixture.detectChanges();

    const btnAndroid = el.querySelector('button[data-platform="android"]') as HTMLButtonElement;
    btnAndroid.click();
    flushAllFour(httpMock, 7, 'android');
    fixture.detectChanges();

    expect(fixture.componentInstance.analytics.days()).toBe(7);
    expect(fixture.componentInstance.analytics.platform()).toBe('android');
  });

  it('calls POST /api/admin/analytics/rollup and reloads all 4 endpoints when Run Rollup is clicked', () => {
    fixture.detectChanges();
    flushAllFour(httpMock, 30, 'all');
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

    flushAllFour(httpMock, 30, 'all');
    fixture.detectChanges();

    expect(fixture.componentInstance.analytics.isRollingUp()).toBe(false);
  });

  it('sorts feature rows when clicking column headers and updates hover readout on activity cells', () => {
    fixture.detectChanges();
    flushAllFour(httpMock, 30, 'all');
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
});

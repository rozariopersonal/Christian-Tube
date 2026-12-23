import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthTokenStore } from '../auth/auth-token.store';
import { ContentPreferencesService } from '../services/content-preferences.service';
import { ReaderAppearanceService } from '../services/reader-appearance.service';
import { ThemeService } from '../theme/theme.service';
import {
  SETTING_DEFAULTS,
  featureKeyForRoute,
} from './analytics.catalog';
import {
  ANALYTICS_QUEUE_STORAGE_KEY,
  WebAnalyticsService,
} from './web-analytics.service';

@Component({ standalone: true, template: '' })
class DummyRouteComponent {}

describe('WebAnalyticsService & catalog', () => {
  let httpMock: HttpTestingController;
  let router: Router;
  let analytics: WebAnalyticsService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T00:00:00.000Z'));
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'feed', component: DummyRouteComponent },
          { path: 'bible', component: DummyRouteComponent },
          { path: 'bible/search', component: DummyRouteComponent },
          { path: 'watch/:id', component: DummyRouteComponent },
          { path: 'settings', component: DummyRouteComponent },
        ]),
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    analytics = TestBed.inject(WebAnalyticsService);
  });

  afterEach(() => {
    httpMock.match((r) => r.url.includes('manifest.json')).forEach((r) => r.flush({}));
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retains failed preference batches and removes only the reserved events', () => {
    analytics.trackFeatureAction('articles', 'open');
    const failed = analytics.reserveForPreferenceSync()!;
    expect(analytics.reserveForPreferenceSync()).toBeNull();
    analytics.finishPreferenceSync(failed, false);
    const batch = analytics.reserveForPreferenceSync()!;
    for (let i = 0; i < 500; i++) analytics.trackFeatureAction('articles', 'next');
    analytics.finishPreferenceSync(batch, true);
    expect(analytics.queuedCount()).toBe(500);
  });

  it('syncs once per day, including preference requests and restarts', () => {
    analytics.trackFeatureAction('articles', 'open');
    const batch = analytics.reserveForPreferenceSync()!;
    analytics.finishPreferenceSync(batch, true);
    analytics.trackFeatureAction('articles', 'read');
    expect(analytics.reserveForPreferenceSync()).toBeNull();
    analytics.flush();
    httpMock.expectNone(r => r.url.endsWith('/api/analytics/events'));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const restarted = TestBed.inject(WebAnalyticsService);
    const http = TestBed.inject(HttpTestingController);
    restarted.flush();
    http.expectNone(r => r.url.endsWith('/api/analytics/events'));
    vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
    restarted.flush();
    const request = http.expectOne(r => r.url.endsWith('/api/analytics/events'));
    request.flush({ message: 'offline' }, { status: 503, statusText: 'Offline' });
    expect(restarted.queuedCount()).toBe(1);
    restarted.flush();
    http.expectOne(r => r.url.endsWith('/api/analytics/events')).flush({ accepted: 1 });
    expect(restarted.queuedCount()).toBe(0);
    http.verify();
  });

  it('maps all canonical routes via featureKeyForRoute and defines 16 SETTING_DEFAULTS', () => {
    expect(Object.keys(SETTING_DEFAULTS)).toHaveLength(16);
    expect(featureKeyForRoute('/feed')).toBe('video_feed');
    expect(featureKeyForRoute('/watch/abc123?t=15')).toBe('video_player');
    expect(featureKeyForRoute('/shorts?shortId=s1')).toBe('shorts');
    expect(featureKeyForRoute('/bible/search?q=grace')).toBe('bible_search');
    expect(featureKeyForRoute('/bible/nasb/1/1')).toBe('bible_reader');
    expect(featureKeyForRoute('/books/123')).toBe('books');
    expect(featureKeyForRoute('/articles')).toBe('articles');
    expect(featureKeyForRoute('/article/a1')).toBe('articles');
    expect(featureKeyForRoute('/audio/series/s1')).toBe('audio_sermons');
    expect(featureKeyForRoute('/songs')).toBe('songs');
    expect(featureKeyForRoute('/song/42')).toBe('songs');
    expect(featureKeyForRoute('/words')).toBe('words_feed');
    expect(featureKeyForRoute('/search?q=hope')).toBe('video_search');
    expect(featureKeyForRoute('/playlists')).toBe('playlists');
    expect(featureKeyForRoute('/watch-later')).toBe('playlists');
    expect(featureKeyForRoute('/channels')).toBe('channels');
    expect(featureKeyForRoute('/subscriptions')).toBe('channels');
    expect(featureKeyForRoute('/history')).toBe('history');
    expect(featureKeyForRoute('/settings')).toBe('settings');
    expect(featureKeyForRoute('/unknown-path')).toBe('other');
  });

  it('tracks route navigation dwell time and flushes batches to /api/analytics/events with platform web', async () => {
    analytics.init();
    analytics.init(); // idempotent

    await router.navigateByUrl('/feed');
    vi.advanceTimersByTime(4500);
    await router.navigateByUrl('/bible');

    expect(analytics.queuedCount()).toBe(1);

    analytics.flush();

    const req = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/api/analytics/events'),
    );
    expect(req.request.body.platform).toBe('web');
    expect(req.request.body.appVersion).toBe('web-2.0');
    expect(req.request.body.deviceId).toBe(
      TestBed.inject(AuthTokenStore).getDeviceId(),
    );
    expect(req.request.body.events).toHaveLength(1);
    expect(req.request.body.events[0]).toMatchObject({
      eventType: 'screen_view',
      featureKey: 'video_feed',
      route: '/feed',
      durationMs: 4500,
    });

    req.flush({ accepted: 1 });
    expect(analytics.queuedCount()).toBe(0);
    expect(localStorage.getItem(ANALYTICS_QUEUE_STORAGE_KEY)).toBe('[]');
  });

  it('computes isDefaultValue and skips unchanged values in trackSettingChange', () => {
    analytics.trackSettingChange('themeMode', 'system', 'system');
    expect(analytics.queuedCount()).toBe(0);

    analytics.trackSettingChange('themeMode', 'system', 'dark');
    analytics.trackSettingChange('themeMode', 'dark', 'system');
    analytics.trackSettingChange('languages', ['en'], ['en']);
    analytics.trackSettingChange('languages', ['en'], ['en', 'ta']);

    expect(analytics.queuedCount()).toBe(3);

    analytics.flush();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/analytics/events'));
    const events = req.request.body.events;
    expect(events[0]).toMatchObject({
      eventType: 'setting_change',
      featureKey: 'settings',
      settingKey: 'themeMode',
      previousValue: 'system',
      settingValue: 'dark',
      isDefaultValue: false,
    });
    expect(events[1]).toMatchObject({
      eventType: 'setting_change',
      settingKey: 'themeMode',
      previousValue: 'dark',
      settingValue: 'system',
      isDefaultValue: true,
    });
    expect(events[2]).toMatchObject({
      eventType: 'setting_change',
      settingKey: 'languages',
      previousValue: '["en"]',
      settingValue: '["en","ta"]',
      isDefaultValue: false,
    });
    req.flush({ accepted: 3 });
  });

  it('persists offline queue in localStorage on HTTP error and enforces 500-event ring buffer cap', () => {
    for (let i = 0; i < 515; i++) {
      analytics.trackFeatureAction('shorts', 'short_swipe', { idx: i });
    }

    expect(analytics.queuedCount()).toBe(500);
    const storedBefore = JSON.parse(
      localStorage.getItem(ANALYTICS_QUEUE_STORAGE_KEY) || '[]',
    ) as Array<{ metadata?: { idx: number } }>;
    expect(storedBefore).toHaveLength(500);
    expect(storedBefore[0].metadata?.idx).toBe(15);
    expect(storedBefore[499].metadata?.idx).toBe(514);

    // First flush sends 50 events; simulate HTTP failure -> all 500 stay queued
    analytics.flush();
    const failedReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/analytics/events'),
    );
    expect(failedReq.request.body.events).toHaveLength(50);
    failedReq.flush(
      { message: 'Offline' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(analytics.queuedCount()).toBe(500);
    const storedAfterError = JSON.parse(
      localStorage.getItem(ANALYTICS_QUEUE_STORAGE_KEY) || '[]',
    );
    expect(storedAfterError).toHaveLength(500);

    // Next flush succeeds -> removes 50 events, leaving 450
    analytics.flush();
    const okReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/analytics/events'),
    );
    expect(okReq.request.body.events).toHaveLength(50);
    okReq.flush({ accepted: 50 });

    for (let i = 0; i < 9; i++) {
      const next = httpMock.expectOne(r => r.url.endsWith('/api/analytics/events'));
      next.flush({ accepted: 50 });
    }
    expect(analytics.queuedCount()).toBe(0);
  });

  it('flushes active dwell on visibilitychange hidden and tracks nudge events', async () => {
    analytics.init();
    await router.navigateByUrl('/bible/search');
    vi.advanceTimersByTime(2000);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));

    const req = httpMock.expectOne((r) => r.url.endsWith('/api/analytics/events'));
    expect(req.request.body.events[0]).toMatchObject({
      eventType: 'screen_view',
      featureKey: 'bible_search',
      durationMs: 2000,
    });
    req.flush({ accepted: 1 });

    vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
    analytics.trackNudgeEvent('nudge_shown', 'words_feed', {
      nudgeId: 'n1',
      cohort: 'treatment',
      triggerReason: 'unused_7d',
    });
    analytics.flush();

    const nudgeReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/analytics/events'),
    );
    expect(nudgeReq.request.body.events[0]).toMatchObject({
      eventType: 'nudge_shown',
      featureKey: 'words_feed',
      metadata: {
        nudgeId: 'n1',
        cohort: 'treatment',
        triggerReason: 'unused_7d',
      },
    });
    nudgeReq.flush({ accepted: 1 });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  it('guards setting instrumentation against remote sync hydration (sync = false)', () => {
    const theme = TestBed.inject(ThemeService);
    const prefs = TestBed.inject(ContentPreferencesService);
    const appearance = TestBed.inject(ReaderAppearanceService);

    // Remote hydration (sync = false) must NOT emit setting_change events
    theme.setThemeMode('dark', false);
    theme.setColorTheme('purple', false);
    prefs.setDefaultPage('bible', false);
    prefs.setLanguages(['ta'], false);
    appearance.setPrimaryBibleVersion('KJV', false);
    expect(analytics.queuedCount()).toBe(0);

    // User-initiated changes emit setting_change events
    theme.setThemeMode('light');
    theme.setAmoled(true);
    prefs.setDefaultPage('words');
    appearance.setFont('literata');
    appearance.setFontSize(20);
    expect(analytics.queuedCount()).toBe(6); // themeMode, isAmoled, defaultPage, readerFontFamily, readerUseSerif, readerFontSize
  });

  it('enriches outgoing events with tzOffsetMinutes without mutating caller metadata and preserves caller-supplied values', async () => {
    const expectedLocalOffset =
      -new Date().getTimezoneOffset() === 0
        ? 0
        : -new Date().getTimezoneOffset();

    analytics.init();
    await router.navigateByUrl('/feed');
    vi.advanceTimersByTime(1500);
    await router.navigateByUrl('/bible');

    const frozenCallerMeta = Object.freeze({ videoId: 'vid-1' });
    const callerWithOffset = { videoId: 'vid-2', tzOffsetMinutes: -300 };
    const callerWithZeroOffset = { videoId: 'vid-3', tzOffsetMinutes: 0 };
    const callerWithNullOffset = {
      videoId: 'vid-4',
      tzOffsetMinutes: null as unknown as number,
    };

    analytics.trackFeatureAction('video_player', 'play', frozenCallerMeta);
    analytics.trackFeatureAction('video_player', 'play', callerWithOffset);
    analytics.trackFeatureAction('video_player', 'play', callerWithZeroOffset);
    analytics.trackFeatureAction('video_player', 'play', callerWithNullOffset);
    analytics.trackFeatureAction('bible_reader', 'bookmark_add');
    analytics.trackSettingChange('themeMode', 'system', 'dark');
    analytics.trackNudgeEvent('nudge_clicked', 'audio_sermons', {
      nudgeId: 'n2',
      cohort: 'treatment',
      triggerReason: 'post_watch',
    });

    // Caller objects remain completely unmutated.
    expect(frozenCallerMeta).toEqual({ videoId: 'vid-1' });
    expect(callerWithOffset).toEqual({
      videoId: 'vid-2',
      tzOffsetMinutes: -300,
    });
    expect(callerWithZeroOffset).toEqual({
      videoId: 'vid-3',
      tzOffsetMinutes: 0,
    });
    expect(callerWithNullOffset).toEqual({
      videoId: 'vid-4',
      tzOffsetMinutes: null,
    });

    analytics.flush();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/analytics/events'));
    expect(req.request.body.appVersion).toBe('web-2.0');

    const events = req.request.body.events as Array<{
      eventType: string;
      metadata?: Record<string, unknown>;
    }>;
    expect(events).toHaveLength(8);
    expect(events[0].metadata).toEqual({
      tzOffsetMinutes: expectedLocalOffset,
    });
    expect(events[1].metadata).toEqual({
      videoId: 'vid-1',
      tzOffsetMinutes: expectedLocalOffset,
    });
    expect(events[2].metadata).toEqual({
      videoId: 'vid-2',
      tzOffsetMinutes: -300,
    });
    expect(events[3].metadata).toEqual({
      videoId: 'vid-3',
      tzOffsetMinutes: 0,
    });
    expect(events[4].metadata).toEqual({
      videoId: 'vid-4',
      tzOffsetMinutes: expectedLocalOffset,
    });
    expect(events[5].metadata).toEqual({
      tzOffsetMinutes: expectedLocalOffset,
    });
    expect(events[6].metadata).toEqual({
      tzOffsetMinutes: expectedLocalOffset,
    });
    expect(events[7].metadata).toEqual({
      nudgeId: 'n2',
      cohort: 'treatment',
      triggerReason: 'post_watch',
      tzOffsetMinutes: expectedLocalOffset,
    });
    req.flush({ accepted: 8 });
  });

  it('computes tzOffsetMinutes accurately across UTC, positive, and negative timezones and backfills legacy queued events', () => {
    const tzSpy = vi.spyOn(Date.prototype, 'getTimezoneOffset');

    // Legacy event already stored in localStorage without tzOffsetMinutes
    localStorage.setItem(
      ANALYTICS_QUEUE_STORAGE_KEY,
      JSON.stringify([
        {
          eventType: 'feature_action',
          featureKey: 'books',
          actionName: 'book_open',
          metadata: { bookId: 'b1' },
          clientTimestamp: '2026-12-13T10:00:00.000Z',
        },
      ]),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const freshHttpMock = TestBed.inject(HttpTestingController);
    const freshAnalytics = TestBed.inject(WebAnalyticsService);

    // 1. IST (getTimezoneOffset = -330 -> tzOffsetMinutes = +330)
    tzSpy.mockReturnValue(-330);
    freshAnalytics.trackFeatureAction('bible_reader', 'open');

    // 2. UTC (getTimezoneOffset = 0 -> tzOffsetMinutes = 0, never -0)
    tzSpy.mockReturnValue(0);
    freshAnalytics.trackFeatureAction('bible_reader', 'open');

    // 3. EST (getTimezoneOffset = 300 -> tzOffsetMinutes = -300)
    tzSpy.mockReturnValue(300);
    freshAnalytics.flush();

    const req = freshHttpMock.expectOne((r) =>
      r.url.endsWith('/api/analytics/events'),
    );
    const events = req.request.body.events as Array<{
      metadata?: Record<string, unknown>;
    }>;
    expect(events).toHaveLength(3);
    expect(events[0].metadata).toEqual({ bookId: 'b1', tzOffsetMinutes: -300 });
    expect(events[1].metadata).toEqual({ tzOffsetMinutes: 330 });
    expect(Object.is(events[2].metadata?.['tzOffsetMinutes'], 0)).toBe(true);
    req.flush({ accepted: 3 });

    freshHttpMock.verify();
  });

  it('includes appVersion in batch payload and supports runtime __APP_CONFIG__.appVersion override', () => {
    const win = window as { __APP_CONFIG__?: { appVersion?: string } };
    const previousConfig = win.__APP_CONFIG__;
    win.__APP_CONFIG__ = { appVersion: 'web-2.4.0' };

    try {
      analytics.trackFeatureAction('video_feed', 'refresh');
      analytics.flush();

      const req = httpMock.expectOne((r) =>
        r.url.endsWith('/api/analytics/events'),
      );
      expect(req.request.body.appVersion).toBe('web-2.4.0');
      req.flush({ accepted: 1 });
    } finally {
      if (previousConfig === undefined) {
        delete win.__APP_CONFIG__;
      } else {
        win.__APP_CONFIG__ = previousConfig;
      }
    }
  });
});

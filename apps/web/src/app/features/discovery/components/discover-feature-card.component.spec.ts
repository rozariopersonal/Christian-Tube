import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import {
  FeatureRecommendation,
  RecommendationsResponse,
} from '../models/feature-recommendation.model';
import {
  DISMISSED_NUDGE_KEY_PREFIX,
  FeatureDiscoveryService,
  GLOBAL_DISMISS_COOLDOWN_MS,
  GLOBAL_DISMISS_STORAGE_KEY,
} from '../services/feature-discovery.service';
import { DiscoverFeatureCardComponent } from './discover-feature-card.component';

const MOCK_REC: FeatureRecommendation = {
  nudgeId: 'nudge-uuid-101',
  featureKey: 'audio_sermons',
  title: 'Listen On the Go',
  subtitle: 'Stream audio sermon series even when your screen is off.',
  ctaLabel: 'Listen Now',
  targetRoute: '/audio',
  iconName: 'headphones',
  triggerReason: 'contextual_video',
  cohort: 'treatment',
  hiddenGemScore: 72.5,
};

const TREATMENT_RESPONSE: RecommendationsResponse = {
  cohort: 'treatment',
  recommendations: [MOCK_REC],
};

describe('DiscoverFeatureCardComponent & FeatureDiscoveryService', () => {
  let fixture: ComponentFixture<DiscoverFeatureCardComponent>;
  let httpMock: HttpTestingController;
  let router: Router;
  let analytics: WebAnalyticsService;
  let tokenStore: AuthTokenStore;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DiscoverFeatureCardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    analytics = TestBed.inject(WebAnalyticsService);
    tokenStore = TestBed.inject(AuthTokenStore);
    fixture = TestBed.createComponent(DiscoverFeatureCardComponent);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  async function flushRecommendationAndShown(
    response: RecommendationsResponse = TREATMENT_RESPONSE,
  ): Promise<void> {
    const analyticsSpy = vi.spyOn(analytics, 'trackNudgeEvent');
    fixture.detectChanges();

    const getReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    expect(getReq.request.params.get('deviceId')).toBe(tokenStore.getDeviceId());
    expect(getReq.request.params.get('platform')).toBe('web');
    expect(getReq.request.params.get('surface')).toBe('feed');
    getReq.flush(response);

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    if (response.cohort === 'treatment' && response.recommendations.length > 0) {
      const shownReq = httpMock.expectOne(
        (req) =>
          req.method === 'POST' &&
          req.url.endsWith('/api/analytics/nudge-feedback') &&
          req.body?.action === 'shown',
      );
      expect(shownReq.request.body).toMatchObject({
        nudgeId: MOCK_REC.nudgeId,
        deviceId: tokenStore.getDeviceId(),
        platform: 'web',
        featureKey: MOCK_REC.featureKey,
        action: 'shown',
        triggerReason: MOCK_REC.triggerReason,
        cohort: 'treatment',
      });
      shownReq.flush({
        status: 'ok',
        nudgeId: MOCK_REC.nudgeId,
        action: 'shown',
      });
      expect(analyticsSpy).toHaveBeenCalledWith(
        'nudge_shown',
        MOCK_REC.featureKey,
        {
          nudgeId: MOCK_REC.nudgeId,
          cohort: 'treatment',
          triggerReason: MOCK_REC.triggerReason,
        },
      );
    }
  }

  it('loads treatment recommendation on init, renders card title/CTA, and posts shown feedback once', async () => {
    await flushRecommendationAndShown();

    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector('.discover-card');
    expect(card).toBeTruthy();
    expect(el.querySelector('.card-title')?.textContent?.trim()).toBe(
      MOCK_REC.title,
    );
    expect(el.querySelector('.card-subtitle')?.textContent?.trim()).toBe(
      MOCK_REC.subtitle,
    );
    expect(el.querySelector('.cta-btn')?.textContent).toContain(
      MOCK_REC.ctaLabel,
    );

    // Re-loading the same nudgeId must not emit a duplicate 'shown' feedback call
    const discovery = TestBed.inject(FeatureDiscoveryService);
    const reloadPromise = discovery.loadRecommendation('feed');
    const secondGet = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    secondGet.flush(TREATMENT_RESPONSE);
    await reloadPromise;

    httpMock.expectNone(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback'),
    );
  });

  it('posts clicked feedback, removes card from DOM, and navigates to targetRoute on CTA click', async () => {
    await flushRecommendationAndShown();

    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const analyticsSpy = vi.spyOn(analytics, 'trackNudgeEvent');

    const ctaBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.cta-btn',
    ) as HTMLButtonElement | null;
    expect(ctaBtn).toBeTruthy();
    ctaBtn!.click();
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeNull();

    const clickedReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'clicked',
    );
    expect(clickedReq.request.body).toMatchObject({
      nudgeId: MOCK_REC.nudgeId,
      featureKey: MOCK_REC.featureKey,
      action: 'clicked',
      platform: 'web',
    });
    clickedReq.flush({
      status: 'ok',
      nudgeId: MOCK_REC.nudgeId,
      action: 'clicked',
    });

    expect(analyticsSpy).toHaveBeenCalledWith(
      'nudge_clicked',
      MOCK_REC.featureKey,
      {
        nudgeId: MOCK_REC.nudgeId,
        cohort: 'treatment',
        triggerReason: MOCK_REC.triggerReason,
      },
    );
    expect(navSpy).toHaveBeenCalledWith(MOCK_REC.targetRoute);
  });

  it('posts dismissed feedback, removes card from DOM, and persists 14-day cooldown in localStorage', async () => {
    await flushRecommendationAndShown();
    const analyticsSpy = vi.spyOn(analytics, 'trackNudgeEvent');

    const dismissBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.dismiss-btn',
    ) as HTMLButtonElement | null;
    expect(dismissBtn).toBeTruthy();
    expect(
      dismissBtn!.querySelector('.material-symbols-rounded')?.getAttribute('aria-hidden'),
    ).toBe('true');
    dismissBtn!.click();
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeNull();

    const dismissedReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'dismissed',
    );
    expect(dismissedReq.request.body).toMatchObject({
      nudgeId: MOCK_REC.nudgeId,
      featureKey: MOCK_REC.featureKey,
      action: 'dismissed',
      platform: 'web',
    });
    dismissedReq.flush({
      status: 'ok',
      nudgeId: MOCK_REC.nudgeId,
      action: 'dismissed',
    });

    expect(analyticsSpy).toHaveBeenCalledWith(
      'nudge_dismissed',
      MOCK_REC.featureKey,
      {
        nudgeId: MOCK_REC.nudgeId,
        cohort: 'treatment',
        triggerReason: MOCK_REC.triggerReason,
      },
    );

    const storedCooldown = localStorage.getItem(
      `${DISMISSED_NUDGE_KEY_PREFIX}${MOCK_REC.featureKey}`,
    );
    expect(storedCooldown).toBeTruthy();
    expect(Number(storedCooldown)).toBeGreaterThan(Date.now());
  });

  it('renders nothing for holdout cohort response and does not post shown feedback', async () => {
    await flushRecommendationAndShown({
      cohort: 'holdout',
      recommendations: [],
    });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeNull();
    httpMock.expectNone(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback'),
    );
  });

  it('filters out locally dismissed featureKeys within 14-day cooldown and handles network errors silently', async () => {
    localStorage.setItem(
      `${DISMISSED_NUDGE_KEY_PREFIX}${MOCK_REC.featureKey}`,
      String(Date.now() + 7 * 24 * 60 * 60 * 1000),
    );

    fixture.detectChanges();
    const getReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    getReq.flush(TREATMENT_RESPONSE);

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeNull();
    httpMock.expectNone(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback'),
    );

    // Network error path
    const discovery = TestBed.inject(FeatureDiscoveryService);
    const errPromise = discovery.loadRecommendation('feed');
    const errReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    errReq.flush(
      { message: 'Server error' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await errPromise;
    expect(discovery.recommendation()).toBeNull();
  });

  it('renders "Smart Setting Tip" badge when triggerReason is contextual_setting', async () => {
    const settingTipRec: FeatureRecommendation = {
      nudgeId: 'nudge-uuid-setting-1',
      featureKey: 'reading_mode',
      title: 'Try Comfortable Reading Mode',
      subtitle: 'Adjust typography and contrast for long study sessions.',
      ctaLabel: 'Open Settings',
      targetRoute: '/settings',
      iconName: 'tune',
      triggerReason: 'contextual_setting',
      cohort: 'treatment',
      hiddenGemScore: 80,
    };

    fixture.detectChanges();
    const getReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    getReq.flush({
      cohort: 'treatment',
      recommendations: [settingTipRec],
    });

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    const shownReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'shown',
    );
    shownReq.flush({
      status: 'ok',
      nudgeId: settingTipRec.nudgeId,
      action: 'shown',
    });

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.discover-card')).toBeTruthy();
    expect(el.querySelector('.trigger-badge')?.textContent).toContain(
      'Smart Setting Tip',
    );
  });

  it('writes ct_web_global_nudge_dismissed_at on dismiss and suppresses different features within 3 days', async () => {
    const booksRec: FeatureRecommendation = {
      nudgeId: 'nudge-uuid-books-1',
      featureKey: 'books',
      title: 'Explore Christian Books',
      subtitle: 'Read classic devotionals and study books offline.',
      ctaLabel: 'Browse Books',
      targetRoute: '/books',
      iconName: 'menu_book',
      triggerReason: 'curated_starter',
      cohort: 'treatment',
      hiddenGemScore: 65,
    };

    fixture.detectChanges();
    const getBooksReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    getBooksReq.flush({
      cohort: 'treatment',
      recommendations: [booksRec],
    });

    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    const shownBooksReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'shown',
    );
    shownBooksReq.flush({
      status: 'ok',
      nudgeId: booksRec.nudgeId,
      action: 'shown',
    });

    const dismissBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.dismiss-btn',
    ) as HTMLButtonElement | null;
    expect(dismissBtn).toBeTruthy();
    expect(
      dismissBtn!.querySelector('.material-symbols-rounded')?.getAttribute('aria-hidden'),
    ).toBe('true');
    dismissBtn!.click();
    fixture.detectChanges();

    const dismissedReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'dismissed',
    );
    dismissedReq.flush({
      status: 'ok',
      nudgeId: booksRec.nudgeId,
      action: 'dismissed',
    });

    expect(
      localStorage.getItem(`${DISMISSED_NUDGE_KEY_PREFIX}books`),
    ).toBeTruthy();
    const globalDismissedAt = localStorage.getItem(GLOBAL_DISMISS_STORAGE_KEY);
    expect(globalDismissedAt).toBeTruthy();
    expect(Number(globalDismissedAt)).toBeGreaterThan(0);

    // Subsequent load within 3 days must suppress even a different feature (audio_sermons)
    // immediately without firing shown or rendering the card.
    const discovery = TestBed.inject(FeatureDiscoveryService);
    await discovery.loadRecommendation('feed');
    fixture.detectChanges();

    expect(discovery.recommendation()).toBeNull();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeNull();
    httpMock.expectNone(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    httpMock.expectNone(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback'),
    );

    // Once the 3-day global cooldown expires, a different feature (audio_sermons) loads normally.
    localStorage.setItem(
      GLOBAL_DISMISS_STORAGE_KEY,
      String(Date.now() - GLOBAL_DISMISS_COOLDOWN_MS - 1000),
    );
    const loadAfterExpiry = discovery.loadRecommendation('feed');
    const getAudioReq = httpMock.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url.endsWith('/api/analytics/recommendations'),
    );
    getAudioReq.flush(TREATMENT_RESPONSE);
    await loadAfterExpiry;
    fixture.detectChanges();

    const shownAudioReq = httpMock.expectOne(
      (req) =>
        req.method === 'POST' &&
        req.url.endsWith('/api/analytics/nudge-feedback') &&
        req.body?.action === 'shown',
    );
    shownAudioReq.flush({
      status: 'ok',
      nudgeId: MOCK_REC.nudgeId,
      action: 'shown',
    });

    expect(discovery.recommendation()?.featureKey).toBe('audio_sermons');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.discover-card'),
    ).toBeTruthy();
    expect(localStorage.getItem(GLOBAL_DISMISS_STORAGE_KEY)).toBeNull();
  });
});

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, Routes, provideRouter } from '@angular/router';
import { routes } from '../../../app.routes';
import { AuthService } from '../../../core/auth/auth.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { ChannelService } from '../../channels/services/channel.service';
import { OnboardingComponent } from './onboarding.component';

@Component({ standalone: true, template: '<p>Stub</p>' })
class StubPageComponent {}

describe('OnboardingComponent', () => {
  let fixture: ComponentFixture<OnboardingComponent>;
  let router: Router;
  let channels: ChannelService;
  let preferences: ContentPreferencesService;
  let appearance: ReaderAppearanceService;
  let theme: ThemeService;
  let auth: AuthService;
  let userSync: UserSyncService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [OnboardingComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    channels = TestBed.inject(ChannelService);
    preferences = TestBed.inject(ContentPreferencesService);
    appearance = TestBed.inject(ReaderAppearanceService);
    theme = TestBed.inject(ThemeService);
    auth = TestBed.inject(AuthService);
    userSync = TestBed.inject(UserSyncService);

    vi.spyOn(channels, 'fetchChannels').mockResolvedValue();
    vi.spyOn(channels, 'loadSubscriptions').mockResolvedValue();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('renders single-screen Quick Start without guest sign-in or multi-step wizard', () => {
    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Welcome to ChristianApp');
    expect(text).toContain('Sign in with Google');
    expect(text).toContain('Choose Your Languages');
    expect(text).toContain('Customize channels, Bible & theme');
    expect(text).toContain('Start Exploring');
    expect(text).not.toContain('Continue as Guest');
    expect(text).not.toContain('Step 1 of 5');
  });

  it('renders a Sign out action inside the signed-in pill and signs out when clicked', () => {
    auth.currentUser.set({
      id: 'u1',
      email: 'u@example.com',
      displayName: 'Grace User',
    });
    const signOutSpy = vi.spyOn(auth, 'signOut').mockImplementation(() => {
      auth.currentUser.set(null);
    });

    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    const btn = (fixture.nativeElement as HTMLElement).querySelector(
      '.signed-in-pill .sign-out-btn button',
    ) as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent?.trim()).toBe('Sign out');

    btn?.click();
    fixture.detectChanges();

    expect(signOutSpy).toHaveBeenCalledTimes(1);
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('filters language chips with the compact search input', () => {
    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('.lang-search-bar input') as HTMLInputElement;
    expect(input).not.toBeNull();

    input.value = 'tam';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const chips = Array.from(host.querySelectorAll('.chip-grid ca-chip')).map((el) =>
      el.textContent?.trim(),
    );
    expect(chips.length).toBe(1);
    expect(chips[0]).toContain('Tamil');

    input.value = 'zzzz-no-match';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.textContent).toContain('No languages match');
    expect(host.querySelector('.chip-grid [role="status"]')?.textContent).toContain('No languages match');
  });

  it('saves languages, auto-picks primary Bible version, auto-follows popular channels, and navigates on Start Exploring', async () => {
    channels.channels.set([
      {
        id: 'ch-en-1',
        title: 'English Ministry',
        avatarUrl: '',
        subscriberCount: 500,
        videoCount: 40,
        isSubscribed: false,
        language: 'en',
        hasShorts: false,
        isActive: true,
      },
      {
        id: 'ch-ta-1',
        title: 'Tamil Ministry',
        avatarUrl: '',
        subscriberCount: 800,
        videoCount: 60,
        isSubscribed: false,
        language: 'ta',
        hasShorts: false,
        isActive: true,
      },
    ]);
    const subscribeSpy = vi.spyOn(channels, 'subscribeMany').mockResolvedValue();

    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    // Switch default 'en' -> 'ta'
    const comp = fixture.componentInstance;
    comp.toggleLanguage('ta');
    comp.toggleLanguage('en');

    await comp.startExploring();

    expect(preferences.preferredLanguages()).toEqual(['ta']);
    expect(appearance.primaryBibleVersion()).toBe('TAOBVSI');
    expect(subscribeSpy).toHaveBeenCalledWith(['ch-ta-1']);
    expect(localStorage.getItem('onboarding_completed')).toBe('true');
    expect(preferences.hasCompletedOnboarding()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/feed');
  });

  it('persists customized Bible version, starter channels, theme mode, and accent color on Start Exploring', async () => {
    channels.channels.set([
      {
        id: 'ch-1',
        title: 'Channel One',
        avatarUrl: '',
        subscriberCount: 900,
        videoCount: 50,
        isSubscribed: false,
        language: 'en',
        hasShorts: false,
        isActive: true,
      },
      {
        id: 'ch-2',
        title: 'Channel Two',
        avatarUrl: '',
        subscriberCount: 600,
        videoCount: 30,
        isSubscribed: false,
        language: 'en',
        hasShorts: false,
        isActive: true,
      },
    ]);
    const subscribeSpy = vi.spyOn(channels, 'subscribeMany').mockResolvedValue();

    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const toggleBtn = host.querySelector('.customize-toggle') as HTMLButtonElement;
    expect(host.querySelector('#customize-panel')).toBeNull();

    toggleBtn.click();
    fixture.detectChanges();
    expect(host.querySelector('#customize-panel')).not.toBeNull();

    const comp = fixture.componentInstance;
    const selectTrigger = host.querySelector('#customize-panel ca-select button[role="combobox"]') as HTMLButtonElement;
    selectTrigger.click();
    fixture.detectChanges();
    const kjvOption = Array.from(host.querySelectorAll<HTMLButtonElement>('#customize-panel [role="option"]')).find((opt) =>
      opt.textContent?.includes('KJV'),
    );
    expect(kjvOption).toBeTruthy();
    kjvOption!.click();
    fixture.detectChanges();

    comp.toggleChannel('ch-1');
    comp.selectThemeMode('dark');
    comp.selectAccentColor('teal');
    fixture.detectChanges();

    await comp.startExploring();

    expect(appearance.primaryBibleVersion()).toBe('KJV');
    expect(subscribeSpy).toHaveBeenCalledWith(['ch-2']);
    expect(theme.themeMode()).toBe('dark');
    expect(theme.colorTheme().id).toBe('teal');
  });

  it('supports AMOLED Black, starter channel search, Select All/Clear, removing 4-chip cap, and Default Start Page', async () => {
    channels.channels.set(
      Array.from({ length: 6 }, (_, i) => ({
        id: `ch-${i + 1}`,
        title: i === 5 ? 'Omega Worship' : `Ministry Channel ${i + 1}`,
        avatarUrl: '',
        subscriberCount: 1000 - i * 100,
        videoCount: 20,
        isSubscribed: false,
        language: 'en',
        hasShorts: false,
        isActive: true,
      })),
    );
    const subscribeSpy = vi.spyOn(channels, 'subscribeMany').mockResolvedValue();

    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('.customize-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();

    // All 6 channels are shown (no 4-chip cap)
    const starterGroup = host.querySelector('[role="group"][aria-label="Starter channels"]')!;
    expect(starterGroup.querySelectorAll('ca-chip.channel-chip').length).toBe(6);

    // Search filters starter channels
    const searchInput = host.querySelector('.channel-search-bar input') as HTMLInputElement;
    searchInput.value = 'omega';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(starterGroup.querySelectorAll('ca-chip.channel-chip').length).toBe(1);
    expect(starterGroup.textContent).toContain('Omega Worship');

    // Clear search and test Clear + Select All
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const bulkBtns = [...host.querySelectorAll<HTMLButtonElement>('.bulk-btn button')];
    const selectAllBtn = bulkBtns.find((b) => b.textContent?.trim() === 'Select All')!;
    const clearBtn = bulkBtns.find((b) => b.textContent?.trim() === 'Clear')!;

    clearBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.effectiveSelectedChannelIds().size).toBe(0);

    selectAllBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.effectiveSelectedChannelIds().size).toBe(6);

    // Toggle AMOLED Black
    const amoledBtn = [...host.querySelectorAll<HTMLButtonElement>('.theme-mode-row button')]
      .find((b) => b.textContent?.trim() === 'AMOLED Black')!;
    expect(amoledBtn).toBeDefined();
    amoledBtn.click();
    fixture.detectChanges();
    expect(amoledBtn.getAttribute('aria-pressed')).toBe('true');

    // Choose Default Start Page = Library
    const pageGroup = host.querySelector('[role="group"][aria-labelledby="default-start-page-label"]')!;
    const libraryBtn = [...pageGroup.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Library'))!;
    expect(libraryBtn).toBeDefined();
    libraryBtn.click();
    fixture.detectChanges();

    await fixture.componentInstance.startExploring();

    expect(theme.isAmoled()).toBe(true);
    expect(preferences.defaultPage()).toBe('library');
    expect(subscribeSpy).toHaveBeenCalledWith(['ch-1', 'ch-2', 'ch-3', 'ch-4', 'ch-5', 'ch-6']);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/library');
  });

  it('enqueues hasCompletedOnboarding when signed in and clicking Start Exploring', async () => {
    auth.currentUser.set({
      id: 'u1',
      email: 'u@example.com',
      displayName: 'Grace User',
    });
    const enqueueSpy = vi.spyOn(userSync, 'enqueuePreference');
    vi.spyOn(channels, 'subscribeMany').mockResolvedValue();

    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    await fixture.componentInstance.startExploring();

    expect(enqueueSpy).toHaveBeenCalledWith('hasCompletedOnboarding', true);
    expect(localStorage.getItem('onboarding_completed')).toBe('true');
    expect(preferences.hasCompletedOnboarding()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/feed');
  });

  it('auto-restores and navigates to default route when a returning user signs in with Google', async () => {
    fixture = TestBed.createComponent(OnboardingComponent);
    fixture.detectChanges();

    auth.currentUser.set({
      id: 'u2',
      email: 'returning@example.com',
      displayName: 'Returning User',
    });
    TestBed.flushEffects();

    userSync.remoteState.set({
      serverTime: Date.now(),
      preferences: {
        languages: ['en'],
        defaultPage: 'bible',
        hasCompletedOnboarding: true,
      },
    });
    TestBed.flushEffects();

    expect(localStorage.getItem('onboarding_completed')).toBe('true');
    expect(preferences.hasCompletedOnboarding()).toBe(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/bible');
  });

  it('seeds preferredLanguages from navigator.language when no local language key exists', () => {
    const langSpy = vi.spyOn(navigator, 'language', 'get').mockReturnValue('ta-IN');
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const freshPrefs = TestBed.inject(ContentPreferencesService);
    expect(freshPrefs.preferredLanguages()).toEqual(['ta']);
    langSpy.mockRestore();
  });

  it('syncs hasCompletedOnboarding from remoteState', () => {
    expect(preferences.hasCompletedOnboarding()).toBe(false);
    userSync.remoteState.set({
      serverTime: Date.now(),
      preferences: { hasCompletedOnboarding: true },
    });
    TestBed.flushEffects();
    expect(preferences.hasCompletedOnboarding()).toBe(true);
    expect(localStorage.getItem('onboarding_completed')).toBe('true');
  });
});

describe('Onboarding routing gate', () => {
  const buildStubRoutes = (): Routes => {
    const shell = routes.find((r) => r.path === '');
    const rootRedirect = shell?.children?.find((c) => c.path === '' && c.pathMatch === 'full');
    return [
      { path: 'onboarding', component: StubPageComponent },
      {
        path: '',
        children: [
          { ...rootRedirect! },
          { path: 'feed', component: StubPageComponent },
          { path: 'watch/:id', component: StubPageComponent },
          { path: 'bible/:version/:book/:chapter', component: StubPageComponent },
          { path: 'settings', component: StubPageComponent },
        ],
      },
    ];
  };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(buildStubRoutes()),
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('redirects fresh unauthenticated root visits to /onboarding', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/onboarding');
  });

  it('redirects root visits to defaultRoute once onboarding is completed', async () => {
    const prefs = TestBed.inject(ContentPreferencesService);
    prefs.setOnboardingCompleted(true, false);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/feed');
  });

  it('redirects authenticated root visits to defaultRoute even if local flag is unset', async () => {
    const auth = TestBed.inject(AuthService);
    auth.currentUser.set({
      id: 'u1',
      email: 'u@example.com',
      displayName: 'Signed In',
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/feed');
  });

  it('does not intercept direct deep links for fresh unauthenticated users', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/watch/abc123');
    expect(router.url).toBe('/watch/abc123');

    await router.navigateByUrl('/bible/kjv/1/1');
    expect(router.url).toBe('/bible/kjv/1/1');

    await router.navigateByUrl('/settings');
    expect(router.url).toBe('/settings');
  });
});

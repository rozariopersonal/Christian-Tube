import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { App } from './app';
import { adminGuard, routes } from './app.routes';
import { ReleaseDataService } from './core/api/release-data.service';
import { AuthService } from './core/auth/auth.service';
import { MainShellComponent } from './core/layout/main-shell.component';
import {
  ScreenClassService,
  needsCollapsedActions,
  screenClassOfWidth,
  supportsPersistentSidebar,
} from './core/layout/screen-class.service';
import { APP_COLOR_THEMES, ThemeService } from './core/theme/theme.service';
import { BooksService } from './features/books/services/books.service';
import { ScriptureRefParserService } from './features/books/services/scripture-ref-parser.service';

describe('App & Phase 1 Core Services', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('should create the root app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should classify Material 3 ScreenClass breakpoints accurately', () => {
    expect(screenClassOfWidth(320)).toBe('compact');
    expect(screenClassOfWidth(599)).toBe('compact');
    expect(screenClassOfWidth(600)).toBe('medium');
    expect(screenClassOfWidth(839)).toBe('medium');
    expect(screenClassOfWidth(840)).toBe('expanded');
    expect(screenClassOfWidth(1400)).toBe('expanded');

    expect(needsCollapsedActions(320)).toBe(true);
    expect(needsCollapsedActions(360)).toBe(false);

    expect(supportsPersistentSidebar(320)).toBe(false);
    expect(supportsPersistentSidebar(768)).toBe(false);
    expect(supportsPersistentSidebar(840)).toBe(false);
    expect(supportsPersistentSidebar(1023)).toBe(false);
    expect(supportsPersistentSidebar(1024)).toBe(true);
    expect(supportsPersistentSidebar(1400)).toBe(true);

    const screen = TestBed.inject(ScreenClassService);
    screen.width.set(768);
    screen.height.set(1024);
    expect(screen.isDesktop()).toBe(false);
    expect(screen.isLandscapeCompact()).toBe(false);
    expect(screen.showNavigationRail()).toBe(true);
    screen.width.set(568);
    screen.height.set(320);
    expect(screen.isLandscapeCompact()).toBe(true);
    expect(screen.showNavigationRail()).toBe(true);
    screen.width.set(375);
    screen.height.set(812);
    expect(screen.isLandscapeCompact()).toBe(false);
    expect(screen.showNavigationRail()).toBe(false);
    expect(screen.collapseReaderActions()).toBe(true);
    screen.width.set(900);
    expect(screen.isDesktop()).toBe(false);
    screen.width.set(1024);
    expect(screen.isDesktop()).toBe(true);
  });

  it('should apply light, dark, amoled, and all 13 accent themes to documentElement', () => {
    const theme = TestBed.inject(ThemeService);
    expect(APP_COLOR_THEMES.length).toBe(13);

    theme.setThemeMode('dark');
    theme.setAmoled(true);
    theme.setColorTheme('red');
    TestBed.flushEffects();

    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.getAttribute('data-amoled')).toBe('true');
    expect(root.style.getPropertyValue('--accent')).toBe('#DC2626');

    theme.setColorTheme('midnightBlue');
    TestBed.flushEffects();
    expect(root.getAttribute('data-accent')).toBe('midnightBlue');
    expect(root.style.getPropertyValue('--accent')).toBe('#1E40AF');
    // In dark AMOLED mode, accentText is lightened for >= 4.5:1 surface contrast,
    // so on-accent (derived from accentText, matching Flutter) picks dark ink.
    expect(root.style.getPropertyValue('--on-accent')).toBe('#000000');

    // YouTube Black uses a light foreground accent in dark/AMOLED mode
    theme.setColorTheme('youtubeBlack');
    TestBed.flushEffects();
    expect(root.style.getPropertyValue('--accent')).toBe('#FFFFFF');
    expect(root.style.getPropertyValue('--on-accent')).toBe('#000000');

    theme.setAmoled(false);
    TestBed.flushEffects();
    expect(root.style.getPropertyValue('--accent')).toBe('#F8FAFC');

    theme.setThemeMode('light');
    TestBed.flushEffects();
    expect(root.style.getPropertyValue('--accent')).toBe('#000000');
    expect(root.style.getPropertyValue('--on-accent')).toBe('#FFFFFF');
  });

  it('should build jsDelivr + raw GitHub fallback URLs with revision cache-busting', () => {
    const releases = TestBed.inject(ReleaseDataService);
    releases.revision.set('rev-42');

    const urls = releases.urlsFor('bibles/NASB/books.json');
    expect(urls.length).toBe(2);
    expect(urls[0]).toContain('cdn.jsdelivr.net/gh/rozariopersonal/Christian-Tube-Releases@main/bibles/NASB/books.json?rv=rev-42');
    expect(urls[1]).toContain('raw.githubusercontent.com/rozariopersonal/Christian-Tube-Releases/main/bibles/NASB/books.json?rv=rev-42');

    const manifestUrls = releases.manifestUrls();
    expect(manifestUrls[0]).toContain('raw.githubusercontent.com/rozariopersonal/Christian-Tube-Releases/main/manifest.json');
    expect(manifestUrls[1]).toContain('cdn.jsdelivr.net/gh/rozariopersonal/Christian-Tube-Releases@main/manifest.json');
    expect(manifestUrls[0].endsWith('/manifest.json')).toBe(true);
  });

  it('should stop prefetchBatch once maxTotalBytes budget is exceeded', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const fetched: string[] = [];
    vi.spyOn(releases, 'getJson').mockImplementation(async (path: string) => {
      fetched.push(path);
      return { payload: 'x'.repeat(600) };
    });

    await releases.prefetchBatch(['a.json', 'b.json', 'c.json', 'd.json'], {
      concurrency: 1,
      maxTotalBytes: 1000,
    });

    expect(fetched.length).toBe(2);
  });

  it('should parse inline and tagged Bible scripture references in books', () => {
    const parser = TestBed.inject(ScriptureRefParserService);

    const inline = parser.parse('Read 1 Cor 13:4-7 and John 3:16 today.');
    const refs = inline.filter((t) => t.ref !== null).map((t) => t.ref!);
    expect(refs.length).toBe(2);
    expect(refs[0].bookNumber).toBe(46);
    expect(refs[0].chapter).toBe(13);
    expect(refs[0].startVerse).toBe(4);
    expect(refs[0].endVerse).toBe(7);
    expect(refs[1].bookNumber).toBe(43);
    expect(refs[1].chapter).toBe(3);
    expect(refs[1].startVerse).toBe(16);

    const tagged = parser.parse('See [ref:19.23.1|Psalm 23:1] for comfort.');
    const taggedRef = tagged.find((t) => t.ref !== null)?.ref;
    expect(taggedRef?.bookNumber).toBe(19);
    expect(taggedRef?.chapter).toBe(23);
    expect(taggedRef?.startVerse).toBe(1);
  });

  it('places Channels in the left sidebar immediately before Settings and not in topbar', () => {
    const screen = TestBed.inject(ScreenClassService);
    screen.width.set(1280);
    const fixture = TestBed.createComponent(MainShellComponent);
    fixture.detectChanges();

    const shell = fixture.componentInstance;
    const miniRoutes = shell.miniRailNav.map((d) => d.route);
    const channelsMiniIdx = miniRoutes.indexOf('/channels');
    const settingsMiniIdx = miniRoutes.indexOf('/settings');
    expect(channelsMiniIdx).toBeGreaterThan(-1);
    expect(channelsMiniIdx).toBe(settingsMiniIdx - 1);

    const studyRoutes = shell.studyNav.map((d) => d.route);
    const channelsStudyIdx = studyRoutes.indexOf('/channels');
    const settingsStudyIdx = studyRoutes.indexOf('/settings');
    expect(channelsStudyIdx).toBeGreaterThan(-1);
    expect(channelsStudyIdx).toBe(settingsStudyIdx - 1);

    const el = fixture.nativeElement as HTMLElement;
    const topbarChannelsLink = el.querySelector('.topbar-right a[routerLink="/channels"]');
    expect(topbarChannelsLink).toBeNull();

    shell.sidebarExpanded.set(true);
    shell.auth.isAdmin.set(true);
    shell.channels.pendingRequestsSummary.set({ channelRequests: 2, videoRequests: 1, total: 3 });
    fixture.detectChanges();
    const badge = el.querySelector('.nav-badge');
    expect(badge?.textContent?.trim()).toBe('3');
  });

  it('infers book language from bookId prefix and generates multi-mirror page & cover image URLs', () => {
    const books = TestBed.inject(BooksService);
    expect(books.inferBookLanguage('ta_a_good_family')).toBe('ta');
    expect(books.inferBookLanguage('hi_woman_why_are_you_weeping')).toBe('hi');
    expect(books.inferBookLanguage('a_godly_family_life')).toBe('en');

    const pageUrls = books.pageImageUrls('ta_a_good_family', 'p1.jpg');
    expect(pageUrls.length).toBeGreaterThanOrEqual(4);
    expect(pageUrls[0]).toContain('cdn.jsdelivr.net/gh/rozariopersonal/Christian-Tube-Releases@main/books/ta/ta_a_good_family/pages/p1.jpg');
    expect(pageUrls[1]).toContain('raw.githubusercontent.com/rozariopersonal/Christian-Tube-Releases/main/books/ta/ta_a_good_family/pages/p1.jpg');

    const coverUrls = books.coverUrls('a_godly_family_life.jpg');
    expect(coverUrls.length).toBe(2);
    expect(coverUrls[0]).toContain('cdn.jsdelivr.net');
    expect(coverUrls[1]).toContain('raw.githubusercontent.com');
  });

  it('protects /admin/users and /admin/analytics with adminGuard redirecting non-admins to /feed', async () => {
    const shellRoute = routes.find((r) => r.path === '');
    const usersRoute = shellRoute?.children?.find((r) => r.path === 'admin/users');
    const analyticsRoute = shellRoute?.children?.find((r) => r.path === 'admin/analytics');

    expect(usersRoute?.canActivate).toContain(adminGuard);
    expect(analyticsRoute?.canActivate).toContain(adminGuard);

    const auth = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    auth.isAdmin.set(false);
    vi.spyOn(auth, 'checkIsAdmin').mockResolvedValue(false);

    const denied = await TestBed.runInInjectionContext(() =>
      adminGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    expect(denied instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(denied as UrlTree)).toBe('/feed');

    auth.isAdmin.set(true);
    const allowed = await TestBed.runInInjectionContext(() =>
      adminGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    expect(allowed).toBe(true);
  });
});

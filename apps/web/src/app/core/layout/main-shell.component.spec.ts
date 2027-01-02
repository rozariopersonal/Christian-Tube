import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ShellVisibilityService } from '../services/shell-visibility.service';
import { MainShellComponent } from './main-shell.component';
import { ScreenClassService } from './screen-class.service';

describe('MainShellComponent visibility & root-tab gating', () => {
  let fixture: ComponentFixture<MainShellComponent>;
  let screen: ScreenClassService;
  let shellVisibility: ShellVisibilityService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [MainShellComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    screen = TestBed.inject(ScreenClassService);
    shellVisibility = TestBed.inject(ShellVisibilityService);
    screen.width.set(390);
    screen.height.set(844);

    fixture = TestBed.createComponent(MainShellComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows bottom nav only on root tab routes in compact portrait', () => {
    const shell = fixture.componentInstance;

    for (const url of [
      '/feed',
      '/feed?tab=sermons',
      '/shorts',
      '/bible',
      '/library',
      '/words',
      '/audio',
      '/audio/',
    ]) {
      shell.currentUrl.set(url);
      fixture.detectChanges();
      expect(shell.showBottomBar(), `expected bottom bar on ${url}`).toBe(true);
      expect(fixture.nativeElement.querySelector('nav.bottom-nav')).not.toBeNull();
    }

    for (const url of [
      '/watch/abc123',
      '/books',
      '/books/book-1',
      '/articles',
      '/article/a-1',
      '/songs',
      '/song/s-1',
      '/channels',
      '/channels/ch-1',
      '/search?q=grace',
      '/history',
      '/watch-later',
      '/playlists',
      '/playlists/p-1',
      '/settings',
      '/audio/series/ser-1',
      '/bible/search',
      '/bible/NASB/1/1',
      '/admin/users',
    ]) {
      shell.currentUrl.set(url);
      fixture.detectChanges();
      expect(shell.showBottomBar(), `expected bottom bar hidden on ${url}`).toBe(false);
      expect(fixture.nativeElement.querySelector('nav.bottom-nav')).toBeNull();
    }
  });

  it('hides bottom bar and top chrome when ShellVisibilityService hides chrome', () => {
    const shell = fixture.componentInstance;
    shell.currentUrl.set('/shorts');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('nav.bottom-nav')).not.toBeNull();

    shellVisibility.setShortPlaying(true);
    fixture.detectChanges();
    expect(shell.showBottomBar()).toBe(false);
    expect(fixture.nativeElement.querySelector('nav.bottom-nav')).toBeNull();
    expect(fixture.nativeElement.querySelector('.shell.chrome-hidden')).not.toBeNull();

    // Desktop rail/topbar also hides while Short is playing.
    screen.width.set(1280);
    screen.height.set(800);
    fixture.detectChanges();
    expect(shell.showTopChrome()).toBe(false);
    expect(fixture.nativeElement.querySelector('header.yt-topbar')).toBeNull();
    expect(fixture.nativeElement.querySelector('aside.yt-sidebar')).toBeNull();

    shellVisibility.setShortPlaying(false);
    fixture.detectChanges();
    expect(shell.showTopChrome()).toBe(true);
    expect(fixture.nativeElement.querySelector('header.yt-topbar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('aside.yt-sidebar')).not.toBeNull();
  });

  it('applies Material 3 shell classes and pill indicators across compact, medium, and expanded breakpoints', () => {
    const shell = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    shell.currentUrl.set('/feed');

    // Compact portrait (< 600px): bottom bar with pill indicators.
    screen.width.set(390);
    screen.height.set(844);
    fixture.detectChanges();
    const shellEl = el.querySelector('.shell') as HTMLElement;
    expect(shellEl.getAttribute('data-screen-class')).toBe('compact');
    expect(shellEl.classList.contains('compact-shell')).toBe(true);
    expect(shellEl.classList.contains('medium-shell')).toBe(false);
    expect(shellEl.classList.contains('expanded-shell')).toBe(false);
    expect(el.querySelectorAll('nav.bottom-nav .bottom-item .pill-indicator').length).toBe(6);
    expect(el.querySelector('app-feedback-modal')).not.toBeNull();
    expect(shell.sidebarWidthCss()).toBe('0px');

    // Medium (600-839px): compact rail with pill indicators and drawer mode toggle.
    screen.width.set(768);
    screen.height.set(1024);
    fixture.detectChanges();
    expect(shellEl.getAttribute('data-screen-class')).toBe('medium');
    expect(shellEl.classList.contains('medium-shell')).toBe(true);
    expect(el.querySelector('nav.bottom-nav')).toBeNull();
    expect(el.querySelector('aside#shell-sidebar.yt-sidebar.mini')).not.toBeNull();
    expect(el.querySelector('.topbar-left .brand-name')).toBeNull();
    expect(el.querySelectorAll('.mini-rail .rail-link .pill-indicator').length).toBe(
      shell.miniRailNav.length,
    );
    expect(shell.isDrawerMode()).toBe(true);
    expect(shell.sidebarWidthCss()).toBe('var(--rail-width)');

    const toggleBtn = el.querySelector('button[aria-controls="shell-sidebar"]') as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    toggleBtn.click();
    fixture.detectChanges();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.drawer-backdrop[aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('aside#shell-sidebar.drawer-open')).not.toBeNull();
    toggleBtn.click();
    fixture.detectChanges();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    // Expanded (>= 840px): brand visible and inline expanded sidebar toggle.
    screen.width.set(840);
    screen.height.set(900);
    fixture.detectChanges();
    expect(shellEl.getAttribute('data-screen-class')).toBe('expanded');
    expect(shellEl.classList.contains('expanded-shell')).toBe(true);
    expect(shell.isDrawerMode()).toBe(false);
    expect(el.querySelector('.topbar-left .brand-name')).not.toBeNull();
    expect(shell.sidebarWidthCss()).toBe('var(--rail-width)');

    toggleBtn.click();
    fixture.detectChanges();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('aside#shell-sidebar.expanded')).not.toBeNull();
    expect(el.querySelector('.drawer-backdrop')).toBeNull();
    expect(shell.sidebarWidthCss()).toBe('var(--ca-sidebar-width)');
  });

  it('closes search suggestions and drawer on Escape and exposes search ARIA attributes', () => {
    const shell = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    shell.currentUrl.set('/feed');
    screen.width.set(768);
    screen.height.set(1024);
    fixture.detectChanges();

    const searchForm = el.querySelector('form.search-form');
    const searchInput = el.querySelector('input.search-input');
    expect(searchForm?.getAttribute('role')).toBe('search');
    expect(searchInput?.getAttribute('aria-controls')).toBe('shell-search-dropdown');

    shell.searchFocused.set(true);
    shell.drawerOpen.set(true);
    fixture.detectChanges();

    // First Escape closes search focus before drawer.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(shell.searchFocused()).toBe(false);
    expect(shell.drawerOpen()).toBe(true);

    // Second Escape closes the drawer.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(shell.drawerOpen()).toBe(false);
  });

  it('aligns compact bottom nav labels/icons and exposes notifications, saved, and whats-new links', () => {
    const shell = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    shell.currentUrl.set('/feed');
    screen.width.set(390);
    screen.height.set(844);
    fixture.detectChanges();

    const bottomItems = Array.from(el.querySelectorAll('nav.bottom-nav .bottom-item'));
    expect(bottomItems[0].textContent).toContain('Videos');
    expect(bottomItems[1].textContent).toContain('bolt');
    expect(bottomItems[1].textContent).toContain('Shorts');

    screen.width.set(1280);
    screen.height.set(800);
    shell.sidebarExpanded.set(true);
    fixture.detectChanges();

    expect(el.querySelector('a.notif-btn[href="/notifications"]')).not.toBeNull();
    expect(el.querySelector('aside#shell-sidebar a[href="/saved"]')).not.toBeNull();
    expect(el.querySelector('aside#shell-sidebar a[href="/whats-new"]')).not.toBeNull();
  });

  it('renders global sign-in popup when auth.signInPromptOpen is true and closes on dismiss', () => {
    const shell = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('ca-modal-sheet')).toBeNull();
    shell.auth.signInPromptOpen.set(true);
    fixture.detectChanges();

    expect(el.querySelector('ca-modal-sheet')).not.toBeNull();
    expect(el.textContent).toContain('Sign in required');
    expect(el.querySelector('app-google-sign-in-button')).not.toBeNull();

    shell.auth.dismissSignInPrompt();
    fixture.detectChanges();
    expect(el.querySelector('ca-modal-sheet')).toBeNull();
  });
});

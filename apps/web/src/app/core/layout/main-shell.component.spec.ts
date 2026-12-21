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
});

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { UserSyncService } from '../../core/services/user-sync.service';
import { Video, parseDurationSeconds } from '../../features/videos/models/video.model';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { WatchQueueService } from '../../features/videos/services/watch-queue.service';
import { SaveToPlaylistModalService } from './save-to-playlist-modal.service';
import { CaToastService } from './feedback/ca-toast.service';
import { VideoCardComponent } from './video-card.component';

function makeVideo(overrides: Partial<Video> = {}): Video {
  return {
    id: 'vid-1',
    title: 'Walk in the Spirit',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    channelId: 'ch-1',
    channelTitle: 'Grace Church',
    viewCount: 1200,
    publishedAt: new Date(Date.now() - 86_400_000).toISOString(),
    duration: '10:00',
    isLive: false,
    ...overrides,
  };
}

describe('parseDurationSeconds', () => {
  it('parses MM:SS and HH:MM:SS formats', () => {
    expect(parseDurationSeconds('10:00')).toBe(600);
    expect(parseDurationSeconds('1:02:03')).toBe(3723);
    expect(parseDurationSeconds('0:00')).toBe(0);
    expect(parseDurationSeconds(undefined)).toBe(0);
    expect(parseDurationSeconds('invalid')).toBe(0);
  });
});

describe('VideoLibraryService & VideoCardComponent watched badge/status', () => {
  let library: VideoLibraryService;
  let fixture: ComponentFixture<VideoCardComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [VideoCardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    library = TestBed.inject(VideoLibraryService);
    fixture = TestBed.createComponent(VideoCardComponent);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('falls back for a failed avatar and tries a new channel image', () => {
    fixture.componentRef.setInput('video', makeVideo({ channelAvatarUrl: 'one.png' }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('.avatar-img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('.avatar-initial')?.textContent?.trim()).toBe('G');
    expect(el.querySelector('.avatar-link')?.getAttribute('aria-label')).toBe('Grace Church');

    fixture.componentRef.setInput('video', makeVideo({ channelTitle: '  தமிழ்', channelAvatarUrl: 'two.png' }));
    fixture.detectChanges();
    expect(el.querySelector('.avatar-img')?.getAttribute('src')).toBe('two.png');
  });

  it('treats live and duration as mutually exclusive passive badges', () => {
    const el = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('video', makeVideo({ duration: ' 10:00 ', isLive: true }));
    fixture.detectChanges();
    expect(el.querySelector('.live-badge')?.textContent?.trim()).toContain('LIVE');
    expect(el.querySelector('.live-badge .badge-icon')?.textContent?.trim()).toBe('sensors');
    expect(el.querySelector('.duration-badge')).toBeNull();
    expect(el.querySelector('.live-badge button')).toBeNull();

    fixture.componentRef.setInput('video', makeVideo({ duration: ' 10:00 ' }));
    fixture.detectChanges();
    expect(el.querySelector('.duration-badge')?.textContent?.trim()).toBe('10:00');
    expect(el.querySelector('.live-badge')).toBeNull();

    fixture.componentRef.setInput('video', makeVideo({ duration: ' 0:00 ' }));
    fixture.detectChanges();
    expect(el.querySelector('.duration-badge')).toBeNull();
  });

  it('shows no watched badge or status for unwatched videos', () => {
    const video = makeVideo();
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.watched-badge')).toBeNull();
    expect(el.querySelector('.watched-status')).toBeNull();
    expect(el.querySelector('.progress-status')).toBeNull();
    expect(el.querySelector('.progress-track')).toBeNull();
  });

  it('shows progress bar and percentage status for in-progress videos even when durationSeconds=0 is later passed', () => {
    const video = makeVideo({ duration: '10:00' });
    library.recordProgress(video, 300, 600);
    // Simulate re-opening the video before player duration is ready
    library.recordProgress(video, 0, 0);

    expect(library.watchStatus(video.id)).toBe('in_progress');
    expect(library.progressFraction(video.id)).toBeCloseTo(0.5);

    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.watched-badge')).toBeNull();
    expect(el.querySelector('.progress-track')).not.toBeNull();
    expect(el.querySelector('.progress-status')?.textContent?.trim()).toBe('50% watched');
  });

  it('shows watched badge and Watched status when video is completed or marked watched', () => {
    const video = makeVideo({ duration: '10:00' });
    library.markWatched(video);

    expect(library.isWatched(video.id)).toBe(true);
    expect(library.watchStatus(video.id)).toBe('watched');
    expect(library.progressFraction(video.id)).toBe(1);

    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.watched-badge')?.textContent).toContain('Watched');
    expect(el.querySelector('.watched-status')?.textContent?.trim()).toBe('Watched');
    expect(el.querySelector('.progress-track')).not.toBeNull();
  });

  it('keeps the Watched badge and shows the latest replay progress together', () => {
    const video = makeVideo();
    library.recordProgress(video, 595, 600);
    expect(library.resumeSeconds(video.id)).toBe(0);
    expect(library.isInProgress(video.id)).toBe(false);

    library.recordProgress(video, 180, 600);
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(library.isWatched(video.id)).toBe(true);
    expect(library.isInProgress(video.id)).toBe(true);
    expect(library.resumeSeconds(video.id)).toBe(180);
    expect(el.querySelector('.watched-badge')?.textContent).toContain('Watched');
    expect(el.querySelector('.progress-status')?.textContent?.trim()).toBe('30% watched');
  });

  it('clears watched badge and status when marked unwatched', () => {
    const video = makeVideo({ duration: '5:00' });
    library.markWatched(video);
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.watched-badge')).not.toBeNull();

    library.markUnwatched(video.id);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.watched-badge')).toBeNull();
    expect(el.querySelector('.watched-status')).toBeNull();
    expect(library.isWatched(video.id)).toBe(false);
  });

  it('keeps keyboard focus in the disclosure until Escape or departure', () => {
    fixture.componentRef.setInput('video', makeVideo());
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const card = host.querySelector<HTMLElement>('.video-card')!;
    const trigger = host.querySelector<HTMLButtonElement>('.more-btn')!;
    const link = host.querySelector<HTMLAnchorElement>('a')!;

    trigger.focus();
    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const action = host.querySelector<HTMLButtonElement>('.card-menu-item')!;
    action.focus();
    card.dispatchEvent(new MouseEvent('mouseleave'));
    expect(fixture.componentInstance.menuOpen()).toBe(true);

    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.card-menu-item')!.focus();
    link.focus();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens Save to playlist modal and shows toast on Watch Later toggle', () => {
    const saveModal = TestBed.inject(SaveToPlaylistModalService);
    const toast = TestBed.inject(CaToastService);
    const video = makeVideo({ id: 'vid-save' });
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const moreBtn = el.querySelector('.more-btn') as HTMLButtonElement;
    moreBtn.click();
    fixture.detectChanges();

    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('.card-menu-item'));
    const saveToPlBtn = items.find((b) => b.textContent?.includes('Save to playlist'));
    expect(saveToPlBtn).toBeDefined();
    saveToPlBtn!.click();
    expect(saveModal.activeVideo()?.id).toBe('vid-save');

    // Re-open menu and toggle Watch Later ON then OFF
    moreBtn.click();
    fixture.detectChanges();
    expect(moreBtn.getAttribute('aria-haspopup')).toBe('menu');
    expect(el.querySelector('.card-menu')?.getAttribute('role')).toBe('menu');
    expect(el.querySelector('.card-menu')?.getAttribute('aria-label')).toBe('Video actions');
    const wlBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((b) => b.textContent?.includes('Watch Later'));
    expect(wlBtn).toBeDefined();
    wlBtn!.click();
    expect(library.isWatchLater('vid-save')).toBe(true);
    expect(toast.toasts().at(-1)?.message).toBe('Saved to Watch Later');

    fixture.componentInstance.toggleWatchLater();
    expect(library.isWatchLater('vid-save')).toBe(false);
    expect(toast.toasts().at(-1)?.message).toBe('Removed from Watch Later');
    toast.clear();
  });

  it('toggles Favourite and Watch Later quick-action buttons with toast and ARIA state', () => {
    const toast = TestBed.inject(CaToastService);
    const video = makeVideo({ id: 'vid-quick' });
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const favBtn = el.querySelector<HTMLButtonElement>('.favourite-btn')!;
    const wlBtn = el.querySelector<HTMLButtonElement>('.watch-later-btn')!;

    expect(favBtn.getAttribute('aria-pressed')).toBe('false');
    expect(favBtn.getAttribute('aria-label')).toBe('Save to Favourites');
    favBtn.click();
    fixture.detectChanges();
    expect(favBtn.getAttribute('aria-pressed')).toBe('true');
    expect(favBtn.getAttribute('aria-label')).toBe('Remove from Favourites');
    expect(toast.toasts().at(-1)?.message).toBe('Saved to Favourites');

    favBtn.click();
    fixture.detectChanges();
    expect(favBtn.getAttribute('aria-pressed')).toBe('false');
    expect(toast.toasts().at(-1)?.message).toBe('Removed from Favourites');

    expect(wlBtn.getAttribute('aria-pressed')).toBe('false');
    wlBtn.click();
    fixture.detectChanges();
    expect(wlBtn.getAttribute('aria-pressed')).toBe('true');
    expect(wlBtn.getAttribute('aria-label')).toBe('Remove from Watch Later');
    expect(toast.toasts().at(-1)?.message).toBe('Saved to Watch Later');
    toast.clear();
  });

  it('hides quick actions and overflow menu when showActions is false', () => {
    fixture.componentRef.setInput('video', makeVideo());
    fixture.componentRef.setInput('showActions', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.card-actions')).toBeNull();
    expect(el.querySelector('.favourite-btn')).toBeNull();
    expect(el.querySelector('.more-btn')).toBeNull();
  });

  it('adds video to queue and shows confirmation toast', () => {
    const toast = TestBed.inject(CaToastService);
    const video = makeVideo({ id: 'vid-queue' });
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.more-btn')!.click();
    fixture.detectChanges();

    const queueBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((b) => b.textContent?.includes('Add to queue'))!;
    queueBtn.click();

    expect(library.queue().map((v) => v.id)).toEqual(['vid-queue']);
    expect(toast.toasts().at(-1)?.message).toBe('Added to queue');
    toast.clear();
  });

  it('queues video as Play next right after the current video', () => {
    const watchQueue = TestBed.inject(WatchQueueService);
    const toast = TestBed.inject(CaToastService);
    const current = makeVideo({ id: 'vid-curr', title: 'Current' });
    const later = makeVideo({ id: 'vid-later', title: 'Later' });
    const target = makeVideo({ id: 'vid-next', title: 'Next Up' });
    fixture.componentRef.setInput('video', target);
    fixture.detectChanges();
    library.queue.set([current, later]);
    watchQueue.setCurrentVideo('vid-curr');

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.more-btn')!.click();
    fixture.detectChanges();

    const playNextBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((b) => b.textContent?.includes('Play next'))!;
    expect(playNextBtn).toBeDefined();
    playNextBtn.click();

    expect(library.queue().map((v) => v.id)).toEqual(['vid-curr', 'vid-next', 'vid-later']);
    expect(toast.toasts().at(-1)?.message).toBe('Playing next');
    toast.clear();
  });

  it('shows Play now action in menu', () => {
    const watchQueue = TestBed.inject(WatchQueueService);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const video = makeVideo({ id: 'vid-play-now' });
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.more-btn')!.click();
    fixture.detectChanges();

    const playNowBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      .find((b) => b.textContent?.includes('Play now'))!;
    expect(playNowBtn).toBeDefined();
    playNowBtn.click();
    expect(watchQueue.currentVideoId()).toBe('vid-play-now');
    expect(navSpy).toHaveBeenCalledWith(['/watch', 'vid-play-now']);
  });

  it('clears stale local favourite entry when unfavouriting while signed in', () => {
    const auth = TestBed.inject(AuthService);
    const userSync = TestBed.inject(UserSyncService);
    vi.spyOn(userSync, 'pullAndFlush').mockResolvedValue();
    vi.spyOn(userSync, 'flushOutbox').mockResolvedValue();
    const video = makeVideo({ id: 'vid-stale-fav' });
    fixture.componentRef.setInput('video', video);
    auth.currentUser.set({ id: 'u1', email: 'u1@example.com', displayName: 'U1' });
    TestBed.flushEffects();
    userSync.remoteState.set({ serverTime: Date.now(), favouriteVideos: [] });

    library.toggleFavourite(video.id);
    expect(library.isFavourite(video.id)).toBe(true);

    fixture.detectChanges();
    expect(fixture.componentInstance.isFavourite()).toBe(true);

    fixture.componentInstance.toggleFavourite();
    fixture.detectChanges();

    expect(library.isFavourite(video.id)).toBe(false);
    expect(fixture.componentInstance.isFavourite()).toBe(false);
  });
});

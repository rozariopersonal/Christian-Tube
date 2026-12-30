import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ChannelService } from '../../channels/services/channel.service';
import { CuratedVideosService } from '../../curated/services/curated-videos.service';
import { ShellVisibilityService } from '../../../core/services/shell-visibility.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { ShortsComponent } from './shorts.component';

const makeShort = (overrides: Partial<Video> = {}): Video => ({
  id: 's1',
  title: 'Short One',
  thumbnailUrl: 'https://img.example.com/s1.jpg',
  channelId: 'ch-1',
  channelTitle: 'Grace Church',
  channelAvatarUrl: 'https://img.example.com/ch1.jpg',
  viewCount: 1200,
  publishedAt: '2026-01-01T00:00:00Z',
  duration: '0:45',
  isLive: false,
  type: 'SHORT',
  ...overrides,
});

describe('ShortsComponent', () => {
  let fixture: ComponentFixture<ShortsComponent>;
  let videos: VideoService;
  let channels: ChannelService;
  let curated: CuratedVideosService;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ShortsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    videos = TestBed.inject(VideoService);
    channels = TestBed.inject(ChannelService);
    curated = TestBed.inject(CuratedVideosService);

    vi.spyOn(channels, 'fetchChannels').mockResolvedValue();
    vi.spyOn(channels, 'loadSubscriptions').mockResolvedValue();
    vi.spyOn(curated, 'fetchPublicGroups').mockResolvedValue([]);
    vi.spyOn(videos, 'fetchShorts').mockResolvedValue();
    TestBed.flushEffects();

    fixture = TestBed.createComponent(ShortsComponent);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('renders header with N Shorts count, Search link (/search?filter=shorts), and Refresh button', () => {
    videos.shorts.set([makeShort({ id: 's1' }), makeShort({ id: 's2', title: 'Short Two' })]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.shorts-count')?.textContent?.trim()).toBe('2 Shorts');

    const searchLink = root.querySelector<HTMLAnchorElement>('a[aria-label="Search Shorts"]');
    expect(searchLink?.getAttribute('href')).toBe('/search?filter=shorts');

    const refreshBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Refresh Shorts"]');
    expect(refreshBtn).not.toBeNull();
    vi.mocked(videos.fetchShorts).mockClear();
    refreshBtn!.click();
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, [], undefined);
  });

  it('renders group chips only for groups with shortCount > 0 and queries server-side on click', () => {
    curated.publicGroups.set([
      {
        id: 'g-1',
        name: 'Daily Devotions',
        iconName: 'menu_book',
        iconColor: 'accent',
        isActive: true,
        sortOrder: 0,
        videoCount: 4,
        shortCount: 3,
        songCount: 0,
        totalCount: 7,
      },
      {
        id: 'g-2',
        name: 'Full Sermons',
        iconName: 'church',
        iconColor: 'accent',
        isActive: true,
        sortOrder: 1,
        videoCount: 10,
        shortCount: 0,
        songCount: 0,
        totalCount: 10,
      },
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const groupAvatars = root.querySelectorAll('app-group-avatar');
    expect(groupAvatars.length).toBe(1);
    expect(root.textContent).toContain('Daily Devotions');
    expect(root.textContent).not.toContain('Full Sermons');

    vi.mocked(videos.fetchShorts).mockClear();
    const groupBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip ca-chip button.chip-main'))
      .find((b) => b.textContent?.includes('Daily Devotions'));
    expect(groupBtn).toBeDefined();
    groupBtn!.click();
    fixture.detectChanges();

    expect([...fixture.componentInstance.selectedGroupIds()]).toEqual(['g-1']);
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, ['g-1'], undefined);
  });

  it('filters shortChannels by hasShorts when present and queries channel server-side on click', () => {
    channels.subscribedIds.set(['ch-1', 'ch-2']);
    channels.channels.set([
      {
        id: 'ch-1',
        title: 'Has Shorts Channel',
        avatarUrl: '',
        subscriberCount: 100,
        videoCount: 5,
        isSubscribed: true,
        hasShorts: true,
        isActive: true,
      },
      {
        id: 'ch-2',
        title: 'No Shorts Channel',
        avatarUrl: '',
        subscriberCount: 50,
        videoCount: 2,
        isSubscribed: true,
        hasShorts: false,
        isActive: true,
      },
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.shortChannels().map((c) => c.id)).toEqual(['ch-1']);

    vi.mocked(videos.fetchShorts).mockClear();
    const chBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip ca-chip button.chip-main'))
      .find((b) => b.textContent?.includes('Has Shorts Channel'));
    expect(chBtn).toBeDefined();
    chBtn!.click();
    fixture.detectChanges();

    expect([...fixture.componentInstance.selectedChannelIds()]).toEqual(['ch-1']);
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, [], ['ch-1']);
  });

  it('renders tile with avatar, duration badge, play affordance, and watched overlays', () => {
    videos.shorts.set([makeShort({ id: 's1', duration: '0:58', channelAvatarUrl: 'https://img.example.com/a.jpg' })]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const tile = root.querySelector('.short-tile');
    expect(tile).not.toBeNull();
    expect(tile?.querySelector('.tile-avatar')).not.toBeNull();
    expect(tile?.querySelector('.short-duration')?.textContent?.trim()).toBe('0:58');
    expect(tile?.querySelector('.short-play-affordance')).not.toBeNull();
    expect(tile?.querySelector('.short-meta')?.textContent?.trim()).toBe('Grace Church');
    expect(tile?.querySelector('.short-meta')?.textContent).not.toContain('·');
  });

  it('shows skeleton cards during initial loading', () => {
    videos.shorts.set([]);
    videos.shortsLoading.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.short-skeleton').length).toBeGreaterThan(0);
    expect(root.querySelector('.status-msg')).toBeNull();
  });

  it('renders full CaErrorStateComponent on initial error and inline retry footer on pagination error', () => {
    videos.shorts.set([]);
    videos.shortsError.set('Network failure');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const errorEl = root.querySelector('ca-error-state');
    expect(errorEl).not.toBeNull();
    expect(root.textContent).toContain('Network failure');

    // Now simulate pagination error with loaded shorts retained
    videos.shorts.set([makeShort({ id: 's1', title: 'Kept Short' })]);
    videos.shortsError.set('Page 2 failed');
    fixture.detectChanges();

    expect(root.querySelectorAll('.short-tile').length).toBe(1);
    expect(root.textContent).toContain('Kept Short');
    expect(root.querySelector('.pagination-error-wrap ca-error-state')).not.toBeNull();
    expect(root.textContent).toContain('Page 2 failed');
  });

  it('renders unfiltered empty state with appName and Refresh button', () => {
    videos.shorts.set([]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const emptyState = root.querySelector('ca-empty-state');
    expect(emptyState).not.toBeNull();
    expect(emptyState?.textContent).toContain('No ChristianApp Shorts available');
    const refreshBtn = emptyState?.querySelector<HTMLButtonElement>('button');
    expect(refreshBtn?.textContent?.trim()).toContain('Refresh');
    vi.mocked(videos.fetchShorts).mockClear();
    refreshBtn!.click();
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, [], undefined);
  });

  it('renders CaEmptyStateComponent with Reset filters action when filtered shorts are empty', () => {
    channels.subscribedIds.set(['ch-1']);
    videos.shorts.set([]);
    fixture.componentInstance.statusFilter.set('watched');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const emptyState = root.querySelector('ca-empty-state');
    expect(emptyState).not.toBeNull();
    expect(emptyState?.textContent).toContain('No Shorts match the selected filters.');
    const resetBtn = emptyState?.querySelector<HTMLButtonElement>('button');
    expect(resetBtn?.textContent?.trim()).toContain('Reset filters');

    resetBtn!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.statusFilter()).toBe('all');
    expect(fixture.componentInstance.selectedChannelIds().size).toBe(0);
    expect(fixture.componentInstance.selectedGroupIds().size).toBe(0);
  });

  it('VideoService.fetchShorts queries server-side with channelIdsOverride without includeGroups', async () => {
    vi.mocked(videos.fetchShorts).mockRestore();
    const promise = videos.fetchShorts(true, [], ['ch-override']);
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(req.request.params.get('type')).toBe('SHORT');
    expect(req.request.params.get('channelIds')).toBe('ch-override');
    expect(req.request.params.has('includeGroups')).toBe(false);
    req.flush({ videos: [{ id: 'ov-1', title: 'Override Short', channelId: 'ch-override', type: 'SHORT' }] });
    await promise;
    expect(videos.shorts().map((s) => s.id)).toEqual(['ov-1']);
    httpMock.verify();
  });

  it('notifies ShellVisibilityService when a Short opens, exits, and on destroy', () => {
    const shellVisibility = TestBed.inject(ShellVisibilityService);
    videos.shorts.set([makeShort({ id: 's1' })]);
    fixture.detectChanges();
    expect(shellVisibility.shortPlaying()).toBe(false);

    fixture.componentInstance.openShort(0);
    fixture.detectChanges();
    expect(shellVisibility.shortPlaying()).toBe(true);
    expect(shellVisibility.hideChrome()).toBe(true);

    fixture.componentInstance.exitStage();
    fixture.detectChanges();
    expect(shellVisibility.shortPlaying()).toBe(false);
    expect(shellVisibility.hideChrome()).toBe(false);

    fixture.componentInstance.openShort(0);
    fixture.detectChanges();
    expect(shellVisibility.shortPlaying()).toBe(true);

    fixture.destroy();
    expect(shellVisibility.shortPlaying()).toBe(false);
    expect(shellVisibility.hideChrome()).toBe(false);
  });

  it('supports keyboard ArrowDown/ArrowUp/Escape navigation and ignores keys inside inputs', () => {
    videos.shorts.set([
      makeShort({ id: 's1', title: 'First' }),
      makeShort({ id: 's2', title: 'Second' }),
    ]);
    fixture.detectChanges();
    fixture.componentInstance.openShort(0);
    fixture.detectChanges();

    // Key inside input is ignored
    const input = document.createElement('input');
    document.body.appendChild(input);
    const inputEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
    Object.defineProperty(inputEvent, 'target', { value: input });
    fixture.componentInstance.onKeyDown(inputEvent);
    expect(fixture.componentInstance.transitionPhase()).toBe('idle');
    input.remove();

    // ArrowDown triggers next transition
    const downEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    fixture.componentInstance.onKeyDown(downEvent);
    expect(downEvent.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.transitionPhase()).toBe('exit');
    expect(fixture.componentInstance.transitionDirection()).toBe('next');

    // Note modal intercepts Escape before exiting stage
    fixture.componentInstance.noteOpen.set(true);
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(fixture.componentInstance.noteOpen()).toBe(false);
    expect(fixture.componentInstance.activeIndex()).toBe(0);

    // Second Escape exits stage
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(fixture.componentInstance.activeIndex()).toBeNull();
  });

  it('toggles Watch Later, Favourite, and Share with toast feedback', async () => {
    const library = TestBed.inject(VideoLibraryService);
    const userSync = TestBed.inject(UserSyncService);
    const toast = TestBed.inject(CaToastService);
    const toastSpy = vi.spyOn(toast, 'show');
    const short = makeShort({ id: 's1', title: 'Shareable Short', groupName: 'Devotions' });
    videos.shorts.set([short]);
    fixture.detectChanges();
    fixture.componentInstance.openShort(0);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.overlay-avatar')).not.toBeNull();
    expect(root.querySelector('.channel-link')?.textContent).toContain('@Grace Church');
    expect(root.querySelector('.channel-link')?.textContent).toContain('Devotions');

    // Watch Later toggle
    const saveBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Save to Watch Later"]');
    expect(saveBtn).not.toBeNull();
    saveBtn!.click();
    fixture.detectChanges();
    expect(library.isWatchLater('s1')).toBe(true);
    expect(toastSpy).toHaveBeenCalledWith('Saved to Watch Later', 'success');

    // Favourite toggle when authenticated
    vi.spyOn(userSync, 'setFavourite').mockReturnValue(true);
    const favBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Favourite Short"]');
    expect(favBtn).not.toBeNull();
    favBtn!.click();
    expect(toastSpy).toHaveBeenCalledWith('Saved to Favourites', 'success');

    // Share fallback to clipboard
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const shareBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Share Short"]');
    shareBtn!.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/watch/s1`);
    expect(toastSpy).toHaveBeenCalledWith('Link copied to clipboard', 'success');
  });

  it('renders feed and playback progress indicators and handles mute/play-pause shortcuts for streamUrl shorts', () => {
    const short = makeShort({
      id: 's1',
      title: 'Stream Short',
      streamUrl: 'https://cdn.example.com/s1.mp4',
    });
    videos.shorts.set([short, makeShort({ id: 's2', title: 'Second' })]);
    fixture.detectChanges();
    fixture.componentInstance.openShort(0);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const feedRail = root.querySelector('.feed-progress-rail');
    expect(feedRail?.getAttribute('aria-valuenow')).toBe('1');
    expect(feedRail?.getAttribute('aria-valuemax')).toBe('2');

    // Mute shortcut
    expect(fixture.componentInstance.isMuted()).toBe(false);
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: 'm', cancelable: true }));
    expect(fixture.componentInstance.isMuted()).toBe(true);

    // Space play/pause shortcut
    const videoEl = root.querySelector('video')!;
    let paused = false;
    Object.defineProperty(videoEl, 'paused', { get: () => paused, configurable: true });
    vi.spyOn(videoEl, 'pause').mockImplementation(() => {
      paused = true;
    });
    vi.spyOn(videoEl, 'play').mockImplementation(() => {
      paused = false;
      return Promise.resolve();
    });
    expect(fixture.componentInstance.isPaused()).toBe(false);
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    expect(fixture.componentInstance.isPaused()).toBe(true);
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: 'k', cancelable: true }));
    expect(fixture.componentInstance.isPaused()).toBe(false);

    // Playback progress updates
    fixture.componentInstance.shortCurrentTime.set(15);
    fixture.componentInstance.shortDuration.set(60);
    fixture.detectChanges();
    const playbackBar = root.querySelector('.playback-progress-track');
    expect(playbackBar?.getAttribute('aria-valuenow')).toBe('25');
    expect(root.querySelector('.playback-time-row')?.textContent).toContain('0:15');
    expect(root.querySelector('.playback-time-row')?.textContent).toContain('1:00');
  });

  it('shows playback error recovery overlay with Retry and Next Short actions and clears on retry', () => {
    videos.shorts.set([
      makeShort({ id: 's1', streamUrl: 'https://cdn.example.com/broken.mp4' }),
      makeShort({ id: 's2', title: 'Next Short' }),
    ]);
    fixture.detectChanges();
    fixture.componentInstance.openShort(0);
    fixture.componentInstance.onShortMediaError();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const alert = root.querySelector('.player-error-overlay[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain("Couldn't play this Short");
    expect(alert?.textContent).toContain('Next Short');
    expect(alert?.querySelector('a[href="/watch/s1"]')).not.toBeNull();

    const retryBtn = alert?.querySelector<HTMLButtonElement>('button.player-recovery-btn.primary');
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.playbackError()).toBeNull();
    expect(root.querySelector('.player-error-overlay')).toBeNull();
  });

  it('sets ARIA group/pressed semantics on shorts filter strip and semantic rail classes in stage', () => {
    videos.shorts.set([makeShort({ id: 's1' })]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const strip = root.querySelector('.shorts-filter-strip');
    expect(strip?.getAttribute('role')).toBe('group');
    const allChip = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip ca-chip button.chip-main'))
      .find((b) => b.textContent?.includes('All'))!;
    expect(allChip.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('.shorts-filter-strip ca-chip.chip-favourite')).not.toBeNull();

    fixture.componentInstance.openShort(0);
    fixture.detectChanges();
    expect(root.querySelector('.side-rail .rail-btn.rail-favourite')).not.toBeNull();
    expect(root.querySelector('.side-rail .rail-btn.rail-watch-later')).not.toBeNull();
  });

  it('renders top-left view count pill with visibility icon and Short fallback', () => {
    videos.shorts.set([
      makeShort({ id: 's1', viewCount: 1500 }),
      makeShort({ id: 's2', viewCount: 0 }),
    ]);
    fixture.detectChanges();

    const pills = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.short-view-pill'),
    );
    expect(pills).toHaveLength(2);
    expect(pills[0].textContent).toContain('visibility');
    expect(pills[0].textContent).toContain('1.5K');
    expect(pills[1].textContent).toContain('Short');
  });

  it('pins icon-only Filters trigger outside scroll strip and orders All, Favourite, groups, top 3 channels', () => {
    channels.subscribedIds.set(['c1', 'c2', 'c3', 'c4']);
    channels.channels.set(
      ['c1', 'c2', 'c3', 'c4'].map((id, i) => ({
        id,
        title: `Channel ${i + 1}`,
        avatarUrl: '',
        subscriberCount: 10,
        videoCount: 5,
        isSubscribed: true,
        hasShorts: true,
        isActive: true,
      })),
    );
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector<HTMLButtonElement>('.shorts-filter-bar > button.filters-trigger');
    expect(trigger).not.toBeNull();
    expect(trigger?.textContent?.trim()).toBe('tune');
    expect(root.querySelector('.shorts-filter-bar > .filter-divider')).not.toBeNull();

    const chips = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip ca-chip button.chip-main'));
    expect(chips[0].textContent?.replace(/^check/, '').trim()).toBe('All');
    expect(chips[1].textContent).toContain('Favourite');
    expect(chips[1].textContent).not.toContain('Favourites');
    expect(chips.some((c) => c.textContent?.includes('Watch Later'))).toBe(false);
    expect(chips.some((c) => c.textContent?.includes('In Progress'))).toBe(false);
    // Only top 3 channels rendered inline in filter strip
    expect(fixture.componentInstance.topShortChannels()).toHaveLength(3);

    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
    try {
      trigger!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.filterSheetOpen()).toBe(true);
      expect(root.querySelector('app-content-filter-sheet')).not.toBeNull();
      fixture.componentInstance.filterSheetOpen.set(false);
      fixture.detectChanges();
    } finally {
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
  });

  it('supports multi-select channels and groups and passes arrays to fetchShorts', () => {
    vi.mocked(videos.fetchShorts).mockClear();
    fixture.componentInstance.onFilterSheetApplied({
      watchStatus: 'unwatched',
      channelIds: ['ch-a', 'ch-b'],
      groupIds: ['g-1', 'g-2'],
    });
    expect([...fixture.componentInstance.selectedChannelIds()]).toEqual(['ch-a', 'ch-b']);
    expect([...fixture.componentInstance.selectedGroupIds()]).toEqual(['g-1', 'g-2']);
    expect(fixture.componentInstance.activeSheetFilterCount()).toBe(5);
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, ['g-1', 'g-2'], ['ch-a', 'ch-b']);
  });

  it('renders Watch Full Sermon CTA, visible rail labels, More details dialog, and double-tap heart burst', () => {
    const userSync = TestBed.inject(UserSyncService);
    vi.spyOn(userSync, 'setFavourite').mockReturnValue(true);
    videos.shorts.set([
      makeShort({
        id: 's1',
        title: 'Clip Short',
        description: 'Full short description',
        sourceVideoId: 'sermon-123',
        clipStartTime: 92,
      }),
    ]);
    fixture.detectChanges();
    fixture.componentInstance.openShort(0);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const cta = root.querySelector<HTMLAnchorElement>('.watch-sermon-cta');
    expect(cta).not.toBeNull();
    expect(cta?.getAttribute('href')).toBe('/watch/sermon-123?start=92');

    const labels = Array.from(root.querySelectorAll('.side-rail .rail-label')).map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toContain('Favourite');
    expect(labels).toContain('Note');
    expect(labels).toContain('Share');
    expect(labels).toContain('More');

    // Open More details dialog and dismiss with Escape
    const moreBtn = root.querySelector<HTMLButtonElement>('button[aria-label="More details"]');
    moreBtn!.click();
    fixture.detectChanges();
    const dialog = root.querySelector('ca-modal-sheet.details-modal dialog[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Full short description');
    fixture.componentInstance.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.detailsOpen()).toBe(false);

    // Double-tap triggers favourite heart burst
    const surface = root.querySelector<HTMLElement>('.embed-gesture-surface');
    surface!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(userSync.setFavourite).toHaveBeenCalled();
  });

  it('reacts to queryParamMap changes for shortId, id, and videoId and aligns playerShorts index when filtered', async () => {
    const { ActivatedRoute, convertToParamMap } = await import('@angular/router');
    const { BehaviorSubject } = await import('rxjs');

    const queryParams$ = new BehaviorSubject(convertToParamMap({}));
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ShortsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: queryParams$.value },
            queryParamMap: queryParams$.asObservable(),
          },
        },
      ],
    }).compileComponents();

    const localVideos = TestBed.inject(VideoService);
    const localChannels = TestBed.inject(ChannelService);
    const localCurated = TestBed.inject(CuratedVideosService);
    vi.spyOn(localChannels, 'fetchChannels').mockResolvedValue();
    vi.spyOn(localChannels, 'loadSubscriptions').mockResolvedValue();
    vi.spyOn(localCurated, 'fetchPublicGroups').mockResolvedValue([]);
    vi.spyOn(localVideos, 'fetchShorts').mockResolvedValue();

    localVideos.shorts.set([
      makeShort({ id: 's-1', channelId: 'ch-a', title: 'First Short' }),
      makeShort({ id: 's-2', channelId: 'ch-b', title: 'Second Short' }),
      makeShort({ id: 's-3', channelId: 'ch-b', title: 'Third Short' }),
    ]);

    const localFixture = TestBed.createComponent(ShortsComponent);
    const comp = localFixture.componentInstance;
    localFixture.detectChanges();

    // Filter to ch-b so s-1 is filtered out, then navigate with ?id=s-3 (matches ch-b at visible index 1)
    comp.selectedChannelIds.set(new Set(['ch-b']));
    queryParams$.next(convertToParamMap({ id: 's-3' }));
    localFixture.detectChanges();

    expect(comp.activeShort()?.id).toBe('s-3');
    expect(comp.activeIndex()).toBe(1);

    // Now navigate with ?videoId=s-1 which is filtered out by ch-b; should fall back to unfiltered list
    queryParams$.next(convertToParamMap({ videoId: 's-1' }));
    localFixture.detectChanges();

    expect(comp.activeShort()?.id).toBe('s-1');
    expect(comp.activeIndex()).toBe(0);
    expect(comp.selectedChannelIds().size).toBe(0);
  });

  it('plays initialShorts from router history state at clamped initialIndex and navigates back on exitStage', async () => {
    const { Location } = await import('@angular/common');
    const { Router } = await import('@angular/router');
    const prevState = history.state;
    history.replaceState(
      {
        initialShorts: [
          makeShort({ id: 'search-1', title: 'Search One' }),
          makeShort({ id: 'search-2', title: 'Search Two' }),
        ],
        initialIndex: 99,
      },
      '',
    );
    try {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ShortsComponent],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([]),
        ],
      }).compileComponents();

      const localVideos = TestBed.inject(VideoService);
      const localChannels = TestBed.inject(ChannelService);
      const localCurated = TestBed.inject(CuratedVideosService);
      const localLocation = TestBed.inject(Location);
      const localRouter = TestBed.inject(Router);
      vi.spyOn(localChannels, 'fetchChannels').mockResolvedValue();
      vi.spyOn(localChannels, 'loadSubscriptions').mockResolvedValue();
      vi.spyOn(localCurated, 'fetchPublicGroups').mockResolvedValue([]);
      vi.spyOn(localVideos, 'fetchShorts').mockResolvedValue();
      const backSpy = vi.spyOn(localLocation, 'back').mockImplementation(() => {});
      const navSpy = vi.spyOn(localRouter, 'navigateByUrl').mockResolvedValue(true);

      const localFixture = TestBed.createComponent(ShortsComponent);
      const comp = localFixture.componentInstance;
      localFixture.detectChanges();

      expect(comp.activeIndex()).toBe(1);
      expect(comp.activeShort()?.id).toBe('search-2');
      expect(comp.visibleShorts().map((s) => s.id)).toEqual(['search-1', 'search-2']);

      comp.exitStage();
      if (window.history.length > 1) {
        expect(backSpy).toHaveBeenCalledTimes(1);
      } else {
        expect(navSpy).toHaveBeenCalledWith('/search');
      }
    } finally {
      history.replaceState(prevState, '');
    }
  });
});

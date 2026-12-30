import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { VideoFeedComponent } from './video-feed.component';

describe('VideoFeedComponent', () => {
  let fixture: ComponentFixture<VideoFeedComponent>;
  let channels: ChannelService;
  let videos: VideoService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [VideoFeedComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    channels = TestBed.inject(ChannelService);
    videos = TestBed.inject(VideoService);
    vi.spyOn(channels, 'fetchChannels').mockResolvedValue();
    vi.spyOn(channels, 'loadSubscriptions').mockResolvedValue();
    TestBed.flushEffects();
    fixture = TestBed.createComponent(VideoFeedComponent);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows a Feed failure with Retry, then an empty filter with Show All', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    const reload = vi.spyOn(component, 'reload').mockImplementation(() => {
      videos.error.set(null);
      videos.isLoading.set(false);
    });
    videos.error.set('Could not connect.');
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Could not connect.');
    root.querySelector<HTMLButtonElement>('ca-error-state button')!.click();
    fixture.detectChanges();
    expect(reload).toHaveBeenCalledOnce();
    expect(root.querySelector('[role=alert]')).toBeNull();

    component.selectFavourite();
    fixture.detectChanges();
    expect(root.querySelector('ca-empty-state [role=status]')?.textContent)
      .toContain('No favourite videos yet.');
    root.querySelector<HTMLButtonElement>('ca-empty-state button')!.click();
    fixture.detectChanges();
    expect(component.hasActiveFilters()).toBe(false);
    expect(component.favouriteOnly()).toBe(false);
  });

  it('uses All for all channels when no channels are followed', () => {
    const spy = vi.spyOn(videos, 'setFilter');
    fixture.detectChanges();

    const chips = (fixture.nativeElement as HTMLElement).querySelectorAll('.filter-strip ca-chip, .filter-strip a.ca-link-btn');
    expect(Array.from(chips).map((c) => c.textContent?.trim())).toEqual([
      'All',
      'favoriteFavourites',
      'watch_laterWatch Later',
      'In Progress',
      '+ Explore Channels',
    ]);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: null,
        channelIds: [],
        groupIds: [],
        onlySubscribed: false,
      }),
    );
  });

  it('omits Followed Channels chip and filters All by followed channels when subscribed', () => {
    channels.channels.set([
      {
        id: 'ch-1',
        title: 'Grace Church',
        description: '',
        avatarUrl: '',
        bannerUrl: '',
        subscriberCount: 100,
        videoCount: 10,
        isSubscribed: true,
        hasShorts: false,
        isActive: true,
      },
    ]);
    channels.subscribedIds.set(['ch-1']);

    const spy = vi.spyOn(videos, 'setFilter');
    fixture.detectChanges();

    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.filter-strip ca-chip, .filter-strip a.ca-link-btn'),
    ).map((c) => c.textContent?.trim());
    expect(labels).not.toContain('Followed Channels');
    expect(labels).toContain('favoriteFavourites');
    expect(labels.find((label) => label === 'All')).toBe('All');
    expect(labels.find((label) => label?.includes('Grace Church'))).toContain(
      'Grace Church',
    );
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: null,
        onlySubscribed: true,
        subscribedIds: ['ch-1'],
      }),
    );
  });

  it('CP-1: Favourite filter displays videos from payloadSnapshot even when not in loaded feed and merges richer feed video', () => {
    const auth = TestBed.inject(AuthService);
    const userSync = TestBed.inject(UserSyncService);
    vi.spyOn(userSync, 'pullAndFlush').mockResolvedValue();
    vi.spyOn(userSync, 'flushOutbox').mockResolvedValue();
    auth.currentUser.set({ id: 'u1', email: 'test@example.com', name: 'Test' } as never);
    userSync.remoteState.set({ serverTime: Date.now(), favouriteVideos: [] });

    userSync.setFavourite({
      itemType: 'favourite_video',
      itemId: 'search-vid-1',
      favourite: true,
      payloadSnapshot: {
        id: 'search-vid-1',
        title: 'Favourite From Search',
        thumbnailUrl: 'https://example.com/s1.jpg',
        channelId: 'ch-9',
        channelTitle: 'Search Channel',
        duration: '12:34',
        viewCount: 500,
        publishedAt: '2026-01-05T00:00:00Z',
        type: 'VIDEO',
      },
    });
    userSync.setFavourite({
      itemType: 'favourite_video',
      itemId: 'feed-vid-1',
      favourite: true,
      payloadSnapshot: {
        id: 'feed-vid-1',
        title: 'Brief Title',
        thumbnailUrl: '',
        channelId: 'ch-1',
        channelTitle: 'Grace',
        duration: '5:00',
        viewCount: 10,
        publishedAt: '2026-01-01T00:00:00Z',
        type: 'VIDEO',
      },
    });

    videos.videos.set([
      {
        id: 'feed-vid-1',
        title: 'Richer Loaded Title',
        description: 'Full description',
        thumbnailUrl: 'https://example.com/f1.jpg',
        channelId: 'ch-1',
        channelTitle: 'Grace Church',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '5:00',
        viewCount: 999,
        isLive: false,
        type: 'VIDEO',
      },
    ]);

    fixture.detectChanges();
    fixture.componentInstance.selectFavourite();
    fixture.detectChanges();

    const displayed = fixture.componentInstance.displayVideos();
    expect(displayed.map((v) => v.id)).toContain('search-vid-1');
    expect(displayed.find((v) => v.id === 'search-vid-1')?.title).toBe('Favourite From Search');
    expect(displayed.find((v) => v.id === 'feed-vid-1')?.title).toBe('Richer Loaded Title');
  });

  it('W-1: reacts to async subscription load by re-filtering feed and refreshing shorts without stale overwrite', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const setFilterSpy = vi.spyOn(videos, 'setFilter');
    const fetchShortsSpy = vi.spyOn(videos, 'fetchShorts');

    fixture.detectChanges();
    expect(setFilterSpy).toHaveBeenCalledWith(
      expect.objectContaining({ onlySubscribed: false, subscribedIds: [] }),
    );

    // Capture initial unfiltered /api/videos request (gen 1)
    const initialReq = httpMock.expectOne(
      (r) => r.url.includes('/api/videos') && r.params.get('type') === 'VIDEO' && !r.params.has('channelIds'),
    );
    // Simulate the shelf entering the viewport before subscriptions resolve.
    void videos.fetchShorts();
    const initialShorts = httpMock.expectOne(
      (r) => r.url.includes('/api/videos') && r.params.get('type') === 'SHORT',
    );

    // Subscriptions resolve asynchronously while initial request is still in flight
    channels.subscribedIds.set(['ch-1']);
    TestBed.flushEffects();

    expect(setFilterSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ onlySubscribed: true, subscribedIds: ['ch-1'] }),
    );
    expect(fetchShortsSpy).toHaveBeenCalledWith(true);

    // Capture filtered /api/videos request (gen 2) and shorts request
    const filteredReq = httpMock.expectOne(
      (r) => r.url.includes('/api/videos') && r.params.get('type') === 'VIDEO' && r.params.get('channelIds') === 'ch-1',
    );
    const shortsReq = httpMock.expectOne(
      (r) => r.url.includes('/api/videos') && r.params.get('type') === 'SHORT' && r.params.get('channelIds') === 'ch-1',
    );

    // Stale unfiltered response arrives first — must be ignored by generation guard
    initialReq.flush([{ id: 'unfiltered-stale', title: 'Stale', type: 'VIDEO' }]);
    initialShorts.flush([{ id: 'stale-short', title: 'Stale Short', type: 'SHORT' }]);
    await Promise.resolve();
    expect(videos.videos()).toEqual([]);

    // Fresh filtered response arrives
    filteredReq.flush([{ id: 'sub-video-1', title: 'Subscribed Video', channelId: 'ch-1', type: 'VIDEO' }]);
    shortsReq.flush([{ id: 'sub-short-1', title: 'Subscribed Short', channelId: 'ch-1', type: 'SHORT' }]);
    await Promise.resolve();
    await Promise.resolve();

    expect(videos.videos().map((v) => v.id)).toEqual(['sub-video-1']);
    expect(videos.shorts().map((s) => s.id)).toEqual(['sub-short-1']);
  });

  it('shows empty favourite videos state and toggles local VideoLibraryService favourites', () => {
    const library = TestBed.inject(VideoLibraryService);
    expect(library.isFavourite('vid-local-1')).toBe(false);
    expect(library.toggleFavourite('vid-local-1')).toBe(true);
    expect(library.isFavourite('vid-local-1')).toBe(true);
    expect(library.toggleFavourite('vid-local-1')).toBe(false);
    expect(library.isFavourite('vid-local-1')).toBe(false);

    fixture.detectChanges();
    fixture.componentInstance.selectFavourite();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No favourite videos yet.',
    );
  });

  it('keeps compact Search, Channels, and group filtering without curation actions', () => {
    const screen = (fixture.componentInstance as any).screen;
    vi.spyOn(screen, 'isCompact').mockReturnValue(true);
    const curated = (fixture.componentInstance as any).curated;
    curated.publicGroups.set([
      {
        id: 'grp-1',
        name: 'Apologetics',
        slug: 'apologetics',
        iconName: 'shield',
        iconColor: 'blue',
        videoCount: 3,
      },
    ]);

    const spy = vi.spyOn(videos, 'setFilter');
    fixture.detectChanges();

    const feed = fixture.nativeElement as HTMLElement;
    const compactActions = Array.from(feed.querySelectorAll('.compact-bar a.icon-btn'));
    expect(compactActions.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Search',
      'Channels',
      'Notifications',
    ]);
    expect(compactActions.map((link) => link.getAttribute('href'))).toEqual([
      '/search',
      '/channels',
      '/notifications',
    ]);
    expect(feed.querySelector('a[href^="/curated-videos"], a[href^="/submit-video"]')).toBeNull();

    const groupChip = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.filter-strip ca-chip button.chip-main'),
    ).find((el) => el.textContent?.includes('Apologetics')) as HTMLButtonElement | undefined;
    expect(groupChip).toBeTruthy();

    groupChip!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedGroupIds()).toEqual(['grp-1']);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ groupIds: ['grp-1'] }));

    groupChip!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedGroupIds()).toEqual([]);
  });

  it('shows Watch Later chip and filters videos from VideoLibraryService.watchLater()', () => {
    const library = TestBed.inject(VideoLibraryService);
    library.watchLater.set([
      {
        id: 'wl-1',
        title: 'Saved Sermon',
        description: '',
        thumbnailUrl: 'https://example.com/wl1.jpg',
        channelId: 'ch-1',
        channelTitle: 'Grace Church',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '10:00',
        viewCount: 50,
        isLive: false,
        type: 'VIDEO',
      },
    ]);

    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const wlChip = Array.from(root.querySelectorAll<HTMLButtonElement>('.filter-strip ca-chip button.chip-main'))
      .find((b) => b.textContent?.includes('Watch Later'))!;
    expect(wlChip).toBeTruthy();

    wlChip.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.watchLaterOnly()).toBe(true);
    expect(fixture.componentInstance.displayVideos().map((v) => v.id)).toEqual(['wl-1']);

    wlChip.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.watchLaterOnly()).toBe(false);
  });

  it('combines multi-select channels and groups via filter modal, shows badge, and passes CSV params to /api/videos', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    // Flush initial unfiltered request
    httpMock.expectOne((r) => r.url.includes('/api/videos') && r.params.get('type') === 'VIDEO').flush([]);
    httpMock.expectNone((r) => r.url.includes('/api/videos') && r.params.get('type') === 'SHORT');

    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector<HTMLButtonElement>('.filters-trigger')!;
    expect(trigger.querySelector('.filters-badge')).toBeNull();

    trigger.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.filtersOpen()).toBe(true);

    fixture.componentInstance.applyModalFilters({
      watchStatus: 'unwatched',
      channelIds: ['ch-1', 'ch-2'],
      groupIds: ['grp-1'],
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.activeFilterCount()).toBe(4);
    expect(trigger.querySelector('.filters-badge')?.textContent?.trim()).toBe('4');

    const combinedReq = httpMock.expectOne(
      (r) =>
        r.url.includes('/api/videos') &&
        r.params.get('type') === 'VIDEO' &&
        r.params.get('channelIds') === 'ch-1,ch-2' &&
        r.params.get('groupIds') === 'grp-1',
    );
    combinedReq.flush([]);

    // Single channel with no groups falls back to channelId param
    fixture.componentInstance.applyModalFilters({
      watchStatus: 'all',
      channelIds: ['ch-1'],
      groupIds: [],
    });
    const singleReq = httpMock.expectOne(
      (r) =>
        r.url.includes('/api/videos') &&
        r.params.get('type') === 'VIDEO' &&
        r.params.get('channelId') === 'ch-1' &&
        !r.params.has('channelIds') &&
        !r.params.has('groupIds'),
    );
    singleReq.flush([]);
  });

  it('shows Load more videos button when filtered empty and hasMore is true', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    videos.videos.set([]);
    videos.isLoading.set(false);
    videos.hasMore.set(true);
    component.watchStatus.set('watched');
    fixture.detectChanges();

    const loadMoreBtn = root.querySelector<HTMLButtonElement>('.load-more-btn');
    expect(loadMoreBtn).toBeTruthy();
    expect(loadMoreBtn?.textContent).toContain('Load more videos');

    const fetchSpy = vi.spyOn(videos, 'fetchVideos').mockResolvedValue();
    loadMoreBtn!.click();
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('shows You are all caught up card with Discover More Channels link when unfiltered and no more videos', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    videos.videos.set([
      {
        id: 'v-1',
        title: 'Sunday Service',
        description: '',
        thumbnailUrl: 'https://example.com/v1.jpg',
        channelId: 'ch-1',
        channelTitle: 'Grace Church',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '45:00',
        viewCount: 100,
        isLive: false,
        type: 'VIDEO',
      },
    ]);
    videos.isLoading.set(false);
    videos.hasMore.set(false);
    fixture.detectChanges();

    const caughtUp = root.querySelector('.caught-up-card');
    expect(caughtUp).toBeTruthy();
    expect(caughtUp?.textContent).toContain("You're all caught up!");
    const discoverLink = caughtUp?.querySelector<HTMLAnchorElement>('a.discover-link');
    expect(discoverLink?.textContent?.trim()).toBe('Discover More Channels');
    expect(discoverLink?.getAttribute('href')).toBe('/channels');
  });

  it('triggers reload from the compact Refresh button', () => {
    fixture.detectChanges();
    videos.isLoading.set(false);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const refreshBtn = root.querySelector<HTMLButtonElement>('.refresh-btn button')!;
    expect(refreshBtn).toBeTruthy();

    const reloadSpy = vi.spyOn(fixture.componentInstance, 'reload');
    refreshBtn.click();
    expect(reloadSpy).toHaveBeenCalledOnce();
  });

  it('sets ARIA group and pressed semantics on filter strip and includes local favourites when signed out', () => {
    const library = TestBed.inject(VideoLibraryService);
    videos.videos.set([
      {
        id: 'local-fav-1',
        title: 'Local Favourite Sermon',
        description: '',
        thumbnailUrl: 'https://example.com/lf1.jpg',
        channelId: 'ch-1',
        channelTitle: 'Grace Church',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '12:00',
        viewCount: 50,
        isLive: false,
        type: 'VIDEO',
      },
    ]);
    library.toggleFavourite('local-fav-1');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const strip = root.querySelector('.filter-strip');
    expect(strip?.getAttribute('role')).toBe('group');
    expect(strip?.getAttribute('aria-label')).toBe('Feed filters');

    const allBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.filter-strip ca-chip button.chip-main'))
      .find((b) => b.textContent?.trim() === 'All')!;
    expect(allBtn.getAttribute('aria-pressed')).toBe('true');

    fixture.componentInstance.selectFavourite();
    fixture.detectChanges();
    expect(allBtn.getAttribute('aria-pressed')).toBe('false');
    expect(fixture.componentInstance.displayVideos().map((v) => v.id)).toEqual(['local-fav-1']);
  });

  it('applies semantic favourite and watch-later chip classes for visual token parity', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.filter-strip ca-chip.chip-favourite')).not.toBeNull();
    expect(root.querySelector('.filter-strip ca-chip.chip-watch-later')).not.toBeNull();
  });

  it('shows Your Feed is Empty with Explore Channels CTA when following 0 channels and no videos loaded', () => {
    fixture.detectChanges();
    channels.subscribedIds.set([]);
    videos.videos.set([]);
    videos.isLoading.set(false);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Your Feed is Empty');
    const cta = root.querySelector<HTMLAnchorElement>('.empty-feed-wrap a.discover-link');
    expect(cta?.textContent?.trim()).toBe('Explore Channels');
    expect(cta?.getAttribute('href')).toBe('/channels');
  });

  it('renders ca-skeleton shimmer cards while loading', () => {
    videos.videos.set([]);
    videos.isLoading.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('ca-skeleton').length).toBe(8);
  });

  it('caps filter strip channel chips to top 3 frequent channels', () => {
    const chList = ['ch-1', 'ch-2', 'ch-3', 'ch-4'].map((id, idx) => ({
      id,
      title: `Channel ${idx + 1}`,
      description: '',
      avatarUrl: '',
      bannerUrl: '',
      subscriberCount: 100,
      videoCount: idx + 1,
      isSubscribed: true,
      hasShorts: false,
      isActive: true,
    }));
    channels.channels.set(chList);
    channels.subscribedIds.set(['ch-1', 'ch-2', 'ch-3', 'ch-4']);
    videos.videos.set([
      {
        id: 'v1',
        title: 'V1',
        description: '',
        thumbnailUrl: '',
        channelId: 'ch-1',
        channelTitle: 'Channel 1',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '5:00',
        viewCount: 1,
        isLive: false,
        type: 'VIDEO',
      },
      {
        id: 'v2',
        title: 'V2',
        description: '',
        thumbnailUrl: '',
        channelId: 'ch-1',
        channelTitle: 'Channel 1',
        channelAvatarUrl: '',
        publishedAt: '2026-01-01T00:00:00Z',
        duration: '5:00',
        viewCount: 1,
        isLive: false,
        type: 'VIDEO',
      },
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const channelChips = Array.from(root.querySelectorAll('.filter-strip ca-chip'))
      .map((el) => el.textContent?.trim() ?? '')
      .filter((t) => t.includes('Channel '));
    expect(channelChips.length).toBe(3);
    expect(channelChips[0]).toContain('Channel 1');
  });

  it('excludes remotely tombstoned videos from Favourites even if locally cached', () => {
    const userSync = TestBed.inject(UserSyncService);
    const library = TestBed.inject(VideoLibraryService);
    const video = {
      id: 'tomb-fav-1',
      title: 'Removed Favourite',
      description: '',
      thumbnailUrl: '',
      channelId: 'ch-1',
      channelTitle: 'Grace Church',
      channelAvatarUrl: '',
      publishedAt: '2026-01-01T00:00:00Z',
      duration: '5:00',
      viewCount: 10,
      isLive: false,
      type: 'VIDEO' as const,
    };
    videos.videos.set([video]);
    library.toggleFavourite(video.id);
    userSync.remoteState.set({
      serverTime: Date.now(),
      favouriteVideos: [],
      favouriteVideoTombstones: { [video.id]: Date.now() },
    });

    fixture.detectChanges();
    fixture.componentInstance.selectFavourite();
    fixture.detectChanges();

    expect(fixture.componentInstance.displayVideos()).toEqual([]);
  });
});

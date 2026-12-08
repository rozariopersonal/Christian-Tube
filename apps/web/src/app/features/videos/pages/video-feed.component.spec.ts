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

  it('uses All for all channels when no channels are followed', () => {
    const spy = vi.spyOn(videos, 'setFilter');
    fixture.detectChanges();

    const chips = (fixture.nativeElement as HTMLElement).querySelectorAll('.pill-chip');
    expect(Array.from(chips).map((c) => c.textContent?.trim())).toEqual([
      'favorite Favourite',
      'video_library Curated',
      'All',
      'Watched',
      'Unwatched',
      'In Progress',
      '+ Explore Channels',
    ]);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: null,
        onlySubscribed: false,
      }),
    );

    const curatedBtn = Array.from(chips).find((c) =>
      c.textContent?.includes('Curated'),
    ) as HTMLButtonElement;
    curatedBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.filterMode()).toBe('curated');
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        curatedOnly: true,
        onlySubscribed: false,
      }),
    );

    videos.videos.set([
      {
        id: 'cur-1',
        title: 'Curated Sermon',
        thumbnailUrl: '',
        channelId: '',
        channelTitle: 'External',
        publishedAt: '2026-01-01T00:00:00Z',
        viewCount: 0,
        isLive: false,
        type: 'VIDEO',
      },
      {
        id: 'ch-vid-1',
        title: 'Channel Sermon',
        thumbnailUrl: '',
        channelId: 'ch-1',
        channelTitle: 'Grace',
        publishedAt: '2026-01-01T00:00:00Z',
        viewCount: 0,
        isLive: false,
        type: 'VIDEO',
      },
    ]);
    expect(fixture.componentInstance.displayVideos().map((v) => v.id)).toEqual(['cur-1']);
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
      (fixture.nativeElement as HTMLElement).querySelectorAll('.pill-chip'),
    ).map((c) => c.textContent?.trim());
    expect(labels).not.toContain('Followed Channels');
    expect(labels).toContain('favorite Favourite');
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
    const initialReq = httpMock.expectOne((r) => r.url.includes('/api/videos') && !r.params.has('channelIds'));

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

  it('renders public group chips, filters via selectGroup, and shows + New/Add in compact mode', () => {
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

    const addBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.compact-bar .icon-btn',
    );
    expect(addBtn?.getAttribute('aria-label')).toBe('New');

    const groupChip = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.pill-chip'),
    ).find((el) => el.textContent?.includes('Apologetics')) as HTMLButtonElement | undefined;
    expect(groupChip).toBeTruthy();

    groupChip!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedGroupId()).toBe('grp-1');
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ groupIds: ['grp-1'] }));

    groupChip!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedGroupId()).toBeNull();
  });
});

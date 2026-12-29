import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { AudioPlayerService } from '../../audio/services/audio-player.service';
import { AudioLibraryService } from '../../audio/services/audio-library.service';
import { ChannelService } from '../../channels/services/channel.service';
import { Video } from '../models/video.model';
import { VideoPlayerService } from '../services/video-player.service';
import { VideoService } from '../services/video.service';
import { ShortsComponent } from './shorts.component';
import { SubscriptionsComponent } from './subscriptions.component';
import { WatchVideoComponent } from './watch-video.component';

function makeVideo(id: string, publishedAt: string, overrides: Partial<Video> = {}): Video {
  return {
    id,
    title: `Video ${id}`,
    description: '',
    thumbnailUrl: `https://example.com/${id}.jpg`,
    channelId: 'ch-1',
    channelTitle: 'Grace Channel',
    channelAvatarUrl: '',
    publishedAt,
    duration: '10:00',
    viewCount: 100,
    isLive: false,
    type: 'VIDEO',
    ...overrides,
  };
}

describe('Web P0 Video UI Fixes (W-1, W-2, W-3, W-4, W-6)', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    try {
      httpMock?.match((r) => r.method === 'GET' && r.url.endsWith('/api/video-groups'))
        .forEach((r) => r.flush([]));
      httpMock?.match((r) => r.method === 'GET' && r.url.includes('/api/audio/track-by-youtube/'))
        .forEach((r) => r.flush(null));
      httpMock?.verify();
    } finally {
      localStorage.clear();
      TestBed.resetTestingModule();
    }
  });

  it('W-1 & W-2: SubscriptionsComponent handles refresh race and sets error with Retry without looping', async () => {
    localStorage.setItem('subscribed_channel_ids', JSON.stringify(['ch-1']));
    TestBed.configureTestingModule({
      imports: [SubscriptionsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const videoService = TestBed.inject(VideoService);

    const querySpy = vi.spyOn(videoService, 'queryVideos');

    // Initial load triggered by ngOnInit rejects with a network error
    querySpy.mockRejectedValueOnce(new Error('Network down'));

    const fixture = TestBed.createComponent(SubscriptionsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.match((r) => r.url.includes('/api/channels')).forEach((r) => r.flush([]));
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(comp.loading()).toBe(false);
    expect(comp.error()).toBe('Network down');
    expect(fixture.nativeElement.textContent).toContain('Network down');
    expect(fixture.nativeElement.textContent).toContain('Retry');

    // Retry clears error and succeeds
    querySpy.mockResolvedValueOnce([makeVideo('v1', '2026-01-01T00:00:00Z')]);
    await comp.loadMore(true);
    fixture.detectChanges();

    expect(comp.error()).toBeNull();
    expect(comp.items().map((v) => v.id)).toEqual(['v1']);

    // W-1: Refresh while loading ignores stale response
    let resolveFirst!: (val: Video[]) => void;
    let resolveSecond!: (val: Video[]) => void;
    querySpy.mockImplementationOnce(
      () => new Promise<Video[]>((res) => { resolveFirst = res; }),
    );
    querySpy.mockImplementationOnce(
      () => new Promise<Video[]>((res) => { resolveSecond = res; }),
    );

    const p1 = comp.loadMore(true);
    expect(comp.loading()).toBe(true);
    const p2 = comp.loadMore(true);

    resolveFirst([makeVideo('stale', '2026-01-01T00:00:00Z')]);
    await p1;
    // Must still be loading because p2 is latest
    expect(comp.loading()).toBe(true);
    expect(comp.items().map((v) => v.id)).toEqual(['v1']);

    resolveSecond([makeVideo('fresh', '2026-01-02T00:00:00Z')]);
    await p2;
    expect(comp.loading()).toBe(false);
    expect(comp.items().map((v) => v.id)).toEqual(['fresh']);
  });

  it('W-3 & W-4: ShortsComponent pauses audio, closes video mini-player, and appends paginated shorts while stage is active', async () => {
    TestBed.configureTestingModule({
      imports: [ShortsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const audioPlayer = TestBed.inject(AudioPlayerService);
    const videoPlayer = TestBed.inject(VideoPlayerService);
    const videoService = TestBed.inject(VideoService);

    const pauseSpy = vi.spyOn(audioPlayer, 'pause');
    const closeMiniSpy = vi.spyOn(videoPlayer, 'closeMiniPlayer');

    const initialShorts = Array.from({ length: 3 }, (_, i) =>
      makeVideo(`s-${i + 1}`, `2026-01-0${i + 1}T00:00:00Z`, { type: 'SHORT' }),
    );

    const fixture = TestBed.createComponent(ShortsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(closeMiniSpy).toHaveBeenCalledTimes(1);

    // Flush channels and curated-shorts requests triggered by ngOnInit
    httpMock.match((r) => r.url.includes('/api/channels')).forEach((r) => r.flush([]));
    httpMock.match((r) => r.url.includes('/api/videos')).forEach((r) => r.flush({ videos: [] }));
    await Promise.resolve();
    fixture.detectChanges();

    // Populate loaded shorts and open Short #1 (index 1)
    videoService.shorts.set(initialShorts);
    fixture.detectChanges();
    comp.openShort(1);
    fixture.detectChanges();
    expect(pauseSpy).toHaveBeenCalledTimes(2);
    expect(closeMiniSpy).toHaveBeenCalledTimes(2);
    expect(comp.activeIndex()).toBe(1);
    expect(comp.visibleShorts().map((s) => s.id)).toEqual(['s-1', 's-2', 's-3']);

    // Simulate background pagination loading more shorts (#4 and #5)
    videoService.shorts.set([
      ...initialShorts,
      makeVideo('s-4', '2026-01-04T00:00:00Z', { type: 'SHORT' }),
      makeVideo('s-5', '2026-01-05T00:00:00Z', { type: 'SHORT' }),
    ]);
    fixture.detectChanges();

    // Prefix and activeIndex are preserved, new shorts appended
    expect(comp.activeIndex()).toBe(1);
    expect(comp.visibleShorts().map((s) => s.id)).toEqual(['s-1', 's-2', 's-3', 's-4', 's-5']);
  });

  it('W-3 & W-6: WatchVideoComponent pauses audio and tolerates 1-item overlap & recovers on retry', async () => {
    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'v-cur' }));
    const queryParamMap$ = new BehaviorSubject(convertToParamMap({}));

    TestBed.configureTestingModule({
      imports: [WatchVideoComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            queryParamMap: queryParamMap$.asObservable(),
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const audioPlayer = TestBed.inject(AudioPlayerService);
    const videoService = TestBed.inject(VideoService);
    vi.spyOn(TestBed.inject(AudioLibraryService), 'findTrackByYoutubeId').mockResolvedValue(null);

    const pauseSpy = vi.spyOn(audioPlayer, 'pause');

    const currentVideo = makeVideo('v-cur', '2026-01-10T00:00:00Z');
    const older1 = makeVideo('v-old-1', '2026-01-09T00:00:00Z');
    const older2 = makeVideo('v-old-2', '2026-01-08T00:00:00Z');
    const older3 = makeVideo('v-old-3', '2026-01-07T00:00:00Z');
    const newer1 = makeVideo('v-new-1', '2026-01-11T00:00:00Z');
    const newer2 = makeVideo('v-new-2', '2026-01-12T00:00:00Z');

    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(currentVideo);
    vi.spyOn(videoService, 'fetchChannelPosition').mockResolvedValue({ newer: 32, older: 32 });

    const querySpy = vi.spyOn(videoService, 'queryVideos').mockResolvedValue([]);
    // Initial recommendations page: returns [older1, older2]
    querySpy.mockResolvedValueOnce([older1, older2]);

    const fixture = TestBed.createComponent(WatchVideoComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(pauseSpy).toHaveBeenCalledTimes(1);

    // Wait for async loadVideo + loadChannelPageCounts + initial loadMoreRecommendations
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));

    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(comp.related().map((v) => v.id)).toEqual(['v-old-1', 'v-old-2']);
    expect(comp.recommendationsLoadError()).toBe(false);

    // Next recommendations page has 1-item overlap (older2 repeated) + 1 new item (older3)
    // W-6: Must NOT throw; must append deduplicated unique item and advance cursor
    querySpy.mockResolvedValueOnce([older2, older3]);
    comp.loadNextRecommendationsPage();
    await new Promise((r) => setTimeout(r, 0));

    expect(comp.recommendationsLoadError()).toBe(false);
    expect(comp.related().map((v) => v.id)).toEqual(['v-old-1', 'v-old-2', 'v-old-3']);

    // Load previous videos: first returns non-advancing page (0 unique items) -> sets error
    querySpy.mockResolvedValueOnce([currentVideo]);
    await comp.loadPreviousVideos();
    expect(comp.previousLoadError()).toBe(true);

    // Retry previous videos with 1-item overlap (currentVideo + newer1 + newer2) -> succeeds
    querySpy.mockResolvedValueOnce([currentVideo, newer1, newer2]);
    await comp.loadPreviousVideos();
    expect(comp.previousLoadError()).toBe(false);
    expect(comp.previousVideos().map((v) => v.id)).toEqual(['v-new-2', 'v-new-1']);
  });

  it('CP-1: WatchVideoComponent passes payloadSnapshot on favourite and shows toast when signed out', async () => {
    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'v-fav-1' }));
    const queryParamMap$ = new BehaviorSubject(convertToParamMap({}));

    TestBed.configureTestingModule({
      imports: [WatchVideoComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            queryParamMap: queryParamMap$.asObservable(),
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const videoService = TestBed.inject(VideoService);
    vi.spyOn(TestBed.inject(AudioLibraryService), 'findTrackByYoutubeId').mockResolvedValue(null);
    const userSync = TestBed.inject(UserSyncService);
    const toast = TestBed.inject(CaToastService);
    const auth = TestBed.inject(AuthService);

    const sample = makeVideo('v-fav-1', '2026-01-10T00:00:00Z');
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(sample);
    vi.spyOn(videoService, 'fetchChannelPosition').mockResolvedValue({ newer: 0, older: 0 });
    vi.spyOn(userSync, 'pullAndFlush').mockResolvedValue();
    vi.spyOn(userSync, 'flushOutbox').mockResolvedValue();

    const setFavouriteSpy = vi.spyOn(userSync, 'setFavourite');
    const toastSpy = vi.spyOn(toast, 'show');

    const fixture = TestBed.createComponent(WatchVideoComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));

    // Signed out: setFavourite returns false and toast prompts sign-in
    comp.toggleFavourite();
    expect(setFavouriteSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'favourite_video',
        itemId: 'v-fav-1',
        favourite: true,
        payloadSnapshot: expect.objectContaining({
          id: 'v-fav-1',
          title: 'Video v-fav-1',
          channelTitle: 'Grace Channel',
          type: 'VIDEO',
        }),
      }),
    );
    expect(toastSpy).toHaveBeenCalledWith('Sign in to favourite videos', 'info');

    // Signed in: setFavourite returns true and no sign-in toast is shown
    toastSpy.mockClear();
    auth.currentUser.set({ id: 'u1', email: 'test@example.com', name: 'Test' } as never);
    userSync.remoteState.set({ serverTime: Date.now(), favouriteVideos: [] });
    comp.toggleFavourite();
    expect(comp.isFavourite()).toBe(true);
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it('CP-1: ShortsComponent passes payloadSnapshot on favourite and shows toast when signed out', async () => {
    TestBed.configureTestingModule({
      imports: [ShortsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const userSync = TestBed.inject(UserSyncService);
    const toast = TestBed.inject(CaToastService);
    const auth = TestBed.inject(AuthService);

    vi.spyOn(userSync, 'pullAndFlush').mockResolvedValue();
    vi.spyOn(userSync, 'flushOutbox').mockResolvedValue();
    const setFavouriteSpy = vi.spyOn(userSync, 'setFavourite');
    const toastSpy = vi.spyOn(toast, 'show');

    const fixture = TestBed.createComponent(ShortsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.match((r) => r.url.includes('/api/channels')).forEach((r) => r.flush([]));
    httpMock.match((r) => r.url.includes('/api/videos')).forEach((r) => r.flush({ videos: [] }));
    await Promise.resolve();
    fixture.detectChanges();

    const short = makeVideo('s-fav-1', '2026-01-12T00:00:00Z', { type: 'SHORT' });

    // Signed out: setFavourite returns false and toast prompts sign-in
    comp.toggleShortFavourite(short);
    expect(setFavouriteSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'favourite_short',
        itemId: 's-fav-1',
        favourite: true,
        payloadSnapshot: expect.objectContaining({
          id: 's-fav-1',
          title: 'Video s-fav-1',
          type: 'SHORT',
        }),
      }),
    );
    expect(toastSpy).toHaveBeenCalledWith('Sign in to favourite Shorts', 'info');

    // Empty favourite filter renders empty state
    comp.toggleFavouriteFilter();
    fixture.detectChanges();
    expect(comp.statusFilter()).toBe('favourite');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No Shorts match the selected filters.');

    // Signed in: setFavourite returns true and favourite filter shows it immediately
    toastSpy.mockClear();
    auth.currentUser.set({ id: 'u1', email: 'test@example.com', name: 'Test' } as never);
    userSync.remoteState.set({ serverTime: Date.now(), favouriteShorts: [] });
    comp.toggleShortFavourite(short);
    fixture.detectChanges();
    expect(comp.isShortFavourite('s-fav-1')).toBe(true);
    expect(comp.visibleShorts().map((s) => s.id)).toContain('s-fav-1');
    expect(toastSpy).toHaveBeenCalledWith('Saved to Favourites', 'success');

    // Open stage and toggle favourite via rail button
    comp.openShort(0);
    fixture.detectChanges();
    const favBtn = (fixture.nativeElement as HTMLElement).querySelector(
      'button.rail-btn[title="Favourite"]',
    ) as HTMLButtonElement | null;
    expect(favBtn).not.toBeNull();
    favBtn!.click();
    fixture.detectChanges();
    expect(comp.isShortFavourite('s-fav-1')).toBe(false);
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock
      .match((r) => r.url.includes('/api/channels/subscriptions') || r.url.includes('/api/user/items'))
      .forEach((r) => r.flush([]));
  });
});

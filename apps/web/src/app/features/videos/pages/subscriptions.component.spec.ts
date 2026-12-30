import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ChannelService } from '../../channels/services/channel.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { SubscriptionsComponent } from './subscriptions.component';

function makeVideo(overrides: Partial<Video> = {}): Video {
  return {
    id: 'sub-v1',
    title: 'Walking in Grace',
    thumbnailUrl: 'https://example.com/t1.jpg',
    channelId: 'ch-1',
    channelTitle: 'Grace Church',
    channelAvatarUrl: '',
    viewCount: 250,
    publishedAt: '2026-01-01T00:00:00Z',
    duration: '15:00',
    isLive: false,
    type: 'VIDEO',
    ...overrides,
  };
}

describe('SubscriptionsComponent', () => {
  let fixture: ComponentFixture<SubscriptionsComponent>;
  let channels: ChannelService;
  let videoService: VideoService;
  let library: VideoLibraryService;

  function createComponent(): ComponentFixture<SubscriptionsComponent> {
    fixture = TestBed.createComponent(SubscriptionsComponent);
    return fixture;
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SubscriptionsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    channels = TestBed.inject(ChannelService);
    videoService = TestBed.inject(VideoService);
    library = TestBed.inject(VideoLibraryService);

    vi.spyOn(channels, 'loadSubscriptions').mockResolvedValue();
    vi.spyOn(channels, 'fetchChannels').mockResolvedValue();
    TestBed.flushEffects();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('refreshes subscriptions before reloading the followed feed on request', async () => {
    const refresh = vi.spyOn(channels, 'loadSubscriptions').mockResolvedValue();
    createComponent();
    await fixture.componentInstance.refreshFollowing();
    expect(refresh).toHaveBeenCalledWith(true);
  });

  it('shows shared empty state when not following any channels', () => {
    channels.subscribedIds.set([]);
    createComponent();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const empty = root.querySelector('ca-empty-state');
    expect(empty?.textContent).toContain('Not following any channels yet');
    expect(empty?.querySelector('button')?.textContent).toContain('Browse Channels');
  });

  it('renders loading skeleton grid with aria-busy while fetching initial videos', () => {
    channels.subscribedIds.set(['ch-1']);
    vi.spyOn(videoService, 'queryVideos').mockImplementation(
      () => new Promise(() => undefined),
    );
    createComponent();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="status"]')?.textContent).toContain(
      'Loading followed channels...',
    );
    expect(root.querySelector('.video-grid[aria-busy="true"]')).toBeTruthy();
  });

  it('filters videos by search query and watch status with ARIA pressed states', async () => {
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

    const v1 = makeVideo({ id: 'v1', title: 'Sermon on Hope', channelTitle: 'Grace Church' });
    const v2 = makeVideo({ id: 'v2', title: 'Evening Worship', channelTitle: 'Mercy Chapel' });
    library.markWatched(v1);

    vi.spyOn(videoService, 'queryVideos').mockResolvedValue([v1, v2]);
    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    // Channel chip fallback avatar initial
    expect(root.querySelector('.chip-avatar.fallback')?.textContent?.trim()).toBe('G');
    expect(root.querySelector('.channel-strip')?.getAttribute('role')).toBe('group');
    expect(root.querySelectorAll('app-video-card').length).toBe(2);

    // Search filter
    const input = root.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'worship';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.displayItems().map((v) => v.id)).toEqual(['v2']);

    // Clear search
    root.querySelector<HTMLButtonElement>('.clear-btn')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.displayItems().length).toBe(2);

    // Watch status filter
    const watchedChip = Array.from(
      root.querySelectorAll<HTMLButtonElement>('.status-strip ca-chip button.chip-main'),
    ).find((b) => b.textContent?.trim() === 'Watched')!;
    watchedChip.click();
    fixture.detectChanges();
    expect(watchedChip.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.componentInstance.displayItems().map((v) => v.id)).toEqual(['v1']);

    // No match empty state + Clear filters
    input.value = 'nonexistent-xyz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const empty = root.querySelector('ca-empty-state');
    expect(empty?.textContent).toContain('No videos match "nonexistent-xyz"');
    empty?.querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.displayItems().length).toBe(2);
  });

  it('shows full error state on initial failure and retries cleanly', async () => {
    channels.subscribedIds.set(['ch-1']);
    const querySpy = vi
      .spyOn(videoService, 'queryVideos')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce([makeVideo({ id: 'v-retry' })]);

    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('ca-error-state [role="alert"]')?.textContent).toContain(
      'Network offline',
    );

    root.querySelector<HTMLButtonElement>('ca-error-state button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(querySpy).toHaveBeenCalledTimes(2);
    expect(root.querySelector('ca-error-state')).toBeNull();
    expect(root.querySelectorAll('app-video-card').length).toBe(1);
    expect(root.querySelector('.caught-up-card')?.textContent).toContain(
      "You're all caught up!",
    );
  });
});

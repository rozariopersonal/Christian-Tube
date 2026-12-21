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
import { Video } from '../models/video.model';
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

  it('renders header with N Shorts count, Search link (/search?type=SHORT), and Refresh button', () => {
    videos.shorts.set([makeShort({ id: 's1' }), makeShort({ id: 's2', title: 'Short Two' })]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.shorts-count')?.textContent?.trim()).toBe('2 Shorts');

    const searchLink = root.querySelector<HTMLAnchorElement>('a[aria-label="Search Shorts"]');
    expect(searchLink?.getAttribute('href')).toBe('/search?type=SHORT');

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
    const groupBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip .pill-chip'))
      .find((b) => b.textContent?.includes('Daily Devotions'));
    expect(groupBtn).toBeDefined();
    groupBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedGroupId()).toBe('g-1');
    expect(videos.fetchShorts).toHaveBeenCalledWith(true, ['g-1']);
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
    const chBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.shorts-filter-strip .pill-chip'))
      .find((b) => b.textContent?.includes('Has Shorts Channel'));
    expect(chBtn).toBeDefined();
    chBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedChannelId()).toBe('ch-1');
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
    expect(tile?.querySelector('app-video-watched-overlays')).not.toBeNull();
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

  it('renders CaEmptyStateComponent with Reset filters action when filtered shorts are empty', () => {
    channels.subscribedIds.set(['ch-1']);
    videos.shorts.set([]);
    fixture.componentInstance.statusFilter.set('watched');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const emptyState = root.querySelector('ca-empty-state');
    expect(emptyState).not.toBeNull();
    const resetBtn = emptyState?.querySelector<HTMLButtonElement>('button');
    expect(resetBtn?.textContent?.trim()).toContain('Reset filters');

    resetBtn!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.statusFilter()).toBe('all');
    expect(fixture.componentInstance.selectedChannelId()).toBeNull();
    expect(fixture.componentInstance.selectedGroupId()).toBeNull();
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
});

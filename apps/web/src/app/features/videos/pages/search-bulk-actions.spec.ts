import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { SaveToPlaylistModalService } from '../../../shared/ui/save-to-playlist-modal.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { BibleService } from '../../bible/services/bible.service';
import { ChannelService } from '../../channels/services/channel.service';
import { UserPlaylist } from '../models/playlist.model';
import { Video } from '../models/video.model';
import { PlaylistService } from '../services/playlist.service';
import { SermonRagService } from '../services/sermon-rag.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { SearchComponent } from './search.component';

const makeVideo = (id: string, title: string, extra?: Partial<Video>): Video => ({
  id,
  title,
  description: '',
  thumbnailUrl: `https://example.com/${id}.jpg`,
  channelId: 'ch-1',
  channelTitle: 'Grace Church',
  publishedAt: '2026-01-01T00:00:00Z',
  duration: '10:00',
  viewCount: 100,
  isLive: false,
  ...extra,
});

describe('SearchComponent Bulk Actions', () => {
  const videos = [
    makeVideo('v1', 'Grace Sermon', { groupName: 'Sunday Series' }),
    makeVideo('v2', 'Faith Teaching'),
  ];
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let queueSig: ReturnType<typeof signal<Video[]>>;
  let watchLaterIds: Set<string>;
  let favouriteIds: Set<string>;
  let playlistsSig: ReturnType<typeof signal<UserPlaylist[]>>;
  let toastShow: ReturnType<typeof vi.fn>;
  let addToQueue: ReturnType<typeof vi.fn>;
  let toggleWatchLater: ReturnType<typeof vi.fn>;
  let toggleFavourite: ReturnType<typeof vi.fn>;
  let setFavourite: ReturnType<typeof vi.fn>;
  let syncFavouriteIds: Set<string>;
  let addVideoToPlaylist: ReturnType<typeof vi.fn>;
  let createPlaylist: ReturnType<typeof vi.fn>;
  let saveModalOpen: ReturnType<typeof vi.fn>;
  let searchVideos: ReturnType<typeof vi.fn<VideoService['searchVideos']>>;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ q: 'grace', type: 'VIDEO' }));
    queueSig = signal<Video[]>([]);
    watchLaterIds = new Set<string>();
    favouriteIds = new Set<string>();
    syncFavouriteIds = new Set<string>();
    playlistsSig = signal<UserPlaylist[]>([
      {
        id: 'pl-1',
        title: 'Sunday Watchlist',
        description: null,
        thumbnailUrl: null,
        videoCount: 0,
        videos: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        clientUpdatedAt: 1,
      },
    ]);
    toastShow = vi.fn();
    saveModalOpen = vi.fn();
    addToQueue = vi.fn((v: Video) => queueSig.update((list) => [...list, v]));
    toggleWatchLater = vi.fn((v: Video) => {
      if (watchLaterIds.has(v.id)) {
        watchLaterIds.delete(v.id);
        return false;
      }
      watchLaterIds.add(v.id);
      return true;
    });
    toggleFavourite = vi.fn((id: string) => {
      if (favouriteIds.has(id)) {
        favouriteIds.delete(id);
        return false;
      }
      favouriteIds.add(id);
      return true;
    });
    setFavourite = vi.fn(() => false);
    addVideoToPlaylist = vi.fn((playlistId: string, video: Video) => {
      const target = playlistsSig().find((p) => p.id === playlistId);
      if (!target || target.videos.some((v) => v.id === video.id)) return false;
      playlistsSig.update((list) =>
        list.map((p) =>
          p.id === playlistId
            ? { ...p, videos: [...p.videos, video], videoCount: p.videos.length + 1 }
            : p,
        ),
      );
      return true;
    });
    createPlaylist = vi.fn((title: string) => {
      const created: UserPlaylist = {
        id: 'pl-new',
        title,
        description: null,
        thumbnailUrl: null,
        videoCount: 0,
        videos: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        clientUpdatedAt: 2,
      };
      playlistsSig.update((list) => [created, ...list]);
      return created;
    });
    searchVideos = vi.fn<VideoService['searchVideos']>().mockResolvedValue(videos);

    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: VideoService, useValue: { searchVideos } },
        { provide: BibleService, useValue: { books: () => [1] } },
        {
          provide: VideoLibraryService,
          useValue: {
            recentSearches: () => [],
            addRecentSearch: vi.fn(),
            removeRecentSearch: vi.fn(),
            clearRecentSearches: vi.fn(),
            queue: queueSig,
            addToQueue,
            isWatchLater: (id: string) => watchLaterIds.has(id),
            toggleWatchLater,
            isFavourite: (id: string) => favouriteIds.has(id),
            toggleFavourite,
            isWatched: () => false,
            isInProgress: () => false,
            progressFraction: () => 0,
            autoplay: signal(false),
            removeFromQueue: vi.fn(),
            clearQueue: vi.fn(),
            setAutoplay: vi.fn(),
          },
        },
        {
          provide: UserSyncService,
          useValue: {
            isFavourite: (_type: string, id: string) => syncFavouriteIds.has(id),
            setFavourite,
          },
        },
        { provide: SaveToPlaylistModalService, useValue: { open: saveModalOpen } },
        {
          provide: PlaylistService,
          useValue: {
            playlists: playlistsSig,
            playlistById: (id: string) => playlistsSig().find((p) => p.id === id) ?? null,
            addVideoToPlaylist,
            createPlaylist,
          },
        },
        { provide: ToastService, useValue: { show: toastShow } },
        { provide: WebAnalyticsService, useValue: { trackFeatureAction: vi.fn() } },
        {
          provide: ChannelService,
          useValue: {
            rankedChannels: () => [],
            subscribedIds: () => [],
            fetchChannels: vi.fn(),
            loadSubscriptions: vi.fn(),
          },
        },
        { provide: SermonRagService, useValue: { searchMoments: vi.fn().mockResolvedValue([]) } },
        { provide: AiSearchLauncherService, useValue: { launchMomentsSummary: vi.fn() } },
      ],
    });
  });

  async function renderLoaded() {
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
  }

  it('enters selection mode, toggles individual rows and Select all, and exposes ARIA semantics', async () => {
    const { fixture, component, root } = await renderLoaded();

    const selectBtn = root.querySelector<HTMLButtonElement>('.select-mode-btn')!;
    expect(selectBtn).not.toBeNull();
    selectBtn.click();
    fixture.detectChanges();

    const bar = root.querySelector<HTMLElement>('.selection-bar')!;
    expect(bar.getAttribute('role')).toBe('toolbar');
    expect(bar.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('0 selected');

    const rows = [...root.querySelectorAll<HTMLElement>('.result-row-selectable')];
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('role')).toBe('checkbox');
    expect(rows[0].getAttribute('aria-checked')).toBe('false');

    rows[0].click();
    fixture.detectChanges();
    expect(rows[0].getAttribute('aria-checked')).toBe('true');
    expect(bar.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('1 selected');

    const toggleAllBtn = [...bar.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Select all',
    )!;
    toggleAllBtn.click();
    fixture.detectChanges();
    expect(component.allVideosSelected()).toBe(true);
    expect(bar.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('2 selected');

    const deselectAllBtn = [...bar.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Deselect all',
    )!;
    deselectAllBtn.click();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(0);

    const cancelBtn = bar.querySelector<HTMLButtonElement>('[aria-label="Cancel selection"]')!;
    cancelBtn.click();
    fixture.detectChanges();
    expect(component.selectionMode()).toBe(false);
    expect(root.querySelector('.selection-bar')).toBeNull();
  });

  it('adds selected videos to Queue, Watch Later, and Favourites while skipping duplicates', async () => {
    const { fixture, component } = await renderLoaded();
    queueSig.set([videos[0]]);
    watchLaterIds.add('v1');
    favouriteIds.add('v2');

    // Queue
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.bulkAddToQueue();
    fixture.detectChanges();
    expect(addToQueue).toHaveBeenCalledTimes(1);
    expect(addToQueue).toHaveBeenCalledWith(videos[1]);
    expect(toastShow).toHaveBeenLastCalledWith('Added 1 video to queue', 'success');
    expect(component.selectionMode()).toBe(false);

    // Watch Later
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.bulkAddToWatchLater();
    expect(toggleWatchLater).toHaveBeenCalledTimes(1);
    expect(toggleWatchLater).toHaveBeenCalledWith(videos[1]);
    expect(toastShow).toHaveBeenLastCalledWith('Saved 1 video to Watch Later', 'success');

    // Favourite
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.bulkFavourite();
    expect(toggleFavourite).toHaveBeenCalledTimes(1);
    expect(toggleFavourite).toHaveBeenCalledWith('v1');
    expect(toastShow).toHaveBeenLastCalledWith('Added 1 video to Favourites', 'success');
  });

  it('opens Add to Playlist picker, adds to existing or creates new playlist, and Escape closes modal first', async () => {
    const { fixture, component, root } = await renderLoaded();

    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.openPlaylistPicker();
    fixture.detectChanges();

    const dialog = root.querySelector<HTMLElement>('.playlist-modal')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(component.newPlaylistTitle()).toBe('Grace');

    // Escape closes modal first, keeping selection mode active
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.playlistPickerOpen()).toBe(false);
    expect(component.selectionMode()).toBe(true);

    // Second Escape exits selection mode
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.selectionMode()).toBe(false);

    // Add to existing playlist
    component.enterSelectionMode();
    component.toggleVideoSelection('v1');
    component.openPlaylistPicker();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.playlist-picker-item')!.click();
    fixture.detectChanges();
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-1', videos[0]);
    expect(toastShow).toHaveBeenLastCalledWith('Added 1 video to "Sunday Watchlist"', 'success');
    expect(component.selectionMode()).toBe(false);

    // Create new playlist and add all selected videos
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.openPlaylistPicker();
    component.newPlaylistTitle.set('Morning Devotional');
    component.createAndAddToPlaylist();
    fixture.detectChanges();
    expect(createPlaylist).toHaveBeenCalledWith('Morning Devotional');
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[0]);
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[1]);
    expect(toastShow).toHaveBeenLastCalledWith('Created "Morning Devotional" with 2 videos', 'success');
    expect(component.selectionMode()).toBe(false);
  });

  it('queues and navigates via Play all button and bulk Play Now / 1-step Create Playlist', async () => {
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const { fixture, component, root } = await renderLoaded();

    const playAllBtn = root.querySelector<HTMLButtonElement>('.play-all-btn')!;
    expect(playAllBtn).not.toBeNull();
    playAllBtn.click();
    expect(queueSig().map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(nav).toHaveBeenCalledWith(['/watch', 'v1']);

    // Bulk Play Now
    nav.mockClear();
    component.enterSelectionMode();
    component.toggleVideoSelection('v2');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.bulk-play-now-btn')!.click();
    expect(queueSig().map((v) => v.id)).toEqual(['v2']);
    expect(nav).toHaveBeenCalledWith(['/watch', 'v2']);
    expect(component.selectionMode()).toBe(false);

    // 1-step Create Playlist pre-filled from search query
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.bulk-create-playlist-btn')!.click();
    expect(createPlaylist).toHaveBeenCalledWith('Grace');
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[0]);
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[1]);
    expect(component.selectionMode()).toBe(false);
  });

  it('renders watched overlays, groupName, and quick options menu on video result cards', async () => {
    const { fixture, root } = await renderLoaded();

    expect(root.querySelectorAll('app-video-watched-overlays')).toHaveLength(2);
    expect(root.querySelector('.res-channel')?.textContent).toContain('Sunday Series');

    const moreBtn = root.querySelector<HTMLButtonElement>('.res-more-btn')!;
    expect(moreBtn).not.toBeNull();
    moreBtn.click();
    fixture.detectChanges();

    const menuItems = [...root.querySelectorAll<HTMLButtonElement>('.res-menu-item')];
    expect(menuItems.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'play_arrow Play now',
      'queue_play_next Play next',
      'queue_music Add to queue',
      'watch_later Watch Later',
      'playlist_add Save',
      'share Share',
    ]);

    menuItems[4].click();
    expect(saveModalOpen).toHaveBeenCalledWith(videos[0]);
  });

  it('renders ca-skeleton placeholders while loading search results', () => {
    searchVideos.mockReturnValue(new Promise(() => {}));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.search-shimmer ca-skeleton')).not.toBeNull();
  });

  it('uses UserSyncService.setFavourite when signed in for bulkFavourite', async () => {
    setFavourite.mockImplementation((input: { itemId: string }) => {
      syncFavouriteIds.add(input.itemId);
      return true;
    });
    const { component } = await renderLoaded();
    syncFavouriteIds.add('v2');

    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.bulkFavourite();

    expect(setFavourite).toHaveBeenCalledTimes(1);
    expect(setFavourite).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'favourite_video',
        itemId: 'v1',
        favourite: true,
      }),
    );
    expect(toggleFavourite).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenLastCalledWith('Added 1 video to Favourites', 'success');
  });

  it('pluralizes channel video counts in CHANNELS results', async () => {
    const channelsService = TestBed.inject(ChannelService) as unknown as {
      rankedChannels: () => unknown[];
      subscribedIds: () => string[];
    };
    channelsService.rankedChannels = () => [
      { id: 'c1', title: 'Grace One', description: '', avatarUrl: '', videoCount: 1 },
      { id: 'c2', title: 'Grace Two', description: '', avatarUrl: '', videoCount: 3 },
    ];
    params.next(convertToParamMap({ q: 'grace', type: 'CHANNELS' }));
    const { root } = await renderLoaded();

    const subs = [...root.querySelectorAll('.ch-sub')].map((el) => el.textContent?.trim());
    expect(subs).toEqual(['1 video', '3 videos']);
  });
});

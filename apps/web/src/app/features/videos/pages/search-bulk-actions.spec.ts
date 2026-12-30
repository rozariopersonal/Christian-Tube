import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { SaveToPlaylistModalService } from '../../../shared/ui/save-to-playlist-modal.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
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
  description: 'A long description that should not render on parity cards',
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
  let playlistsSig: ReturnType<typeof signal<UserPlaylist[]>>;
  let toastShow: ReturnType<typeof vi.fn>;
  let addToQueue: ReturnType<typeof vi.fn>;
  let toggleWatchLater: ReturnType<typeof vi.fn>;
  let addVideoToPlaylist: ReturnType<typeof vi.fn>;
  let createPlaylist: ReturnType<typeof vi.fn>;
  let saveModalOpen: ReturnType<typeof vi.fn>;
  let searchVideos: ReturnType<typeof vi.fn<VideoService['searchVideos']>>;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ q: 'grace' }));
    queueSig = signal<Video[]>([]);
    watchLaterIds = new Set<string>();
    playlistsSig = signal<UserPlaylist[]>([]);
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
            isWatched: () => false,
            isInProgress: () => false,
            progressFraction: () => 0,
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
        { provide: CaToastService, useValue: { show: toastShow } },
        { provide: WebAnalyticsService, useValue: { trackFeatureAction: vi.fn() } },
        {
          provide: SermonRagService,
          useValue: {
            searchMoments: vi.fn().mockResolvedValue([]),
            recordResultClick: vi.fn(),
          },
        },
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

  it('enters selection mode with only mobile bulk actions, hides Play all, and toggles selection', async () => {
    const { fixture, component, root } = await renderLoaded();

    expect(root.querySelector('.play-all-btn')).not.toBeNull();
    const selectBtn = root.querySelector<HTMLButtonElement>('.select-mode-btn button')!;
    expect(selectBtn).not.toBeNull();
    selectBtn.click();
    fixture.detectChanges();

    expect(root.querySelector('.play-all-btn')).toBeNull();

    const bar = root.querySelector<HTMLElement>('.selection-bar')!;
    expect(bar.getAttribute('role')).toBe('toolbar');
    expect(bar.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('0 selected');

    const actionLabels = [...bar.querySelectorAll<HTMLButtonElement>('.selection-bar-actions button')].map(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(actionLabels).toEqual([
      'play_arrowPlay Now',
      'watch_laterWatch Later',
      'playlist_addCreate Playlist',
    ]);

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

  it('adds selected videos to Watch Later while skipping duplicates', async () => {
    const { component } = await renderLoaded();
    watchLaterIds.add('v1');

    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.bulkAddToWatchLater();
    expect(toggleWatchLater).toHaveBeenCalledTimes(1);
    expect(toggleWatchLater).toHaveBeenCalledWith(videos[1]);
    expect(toastShow).toHaveBeenLastCalledWith('Saved 1 video to Watch Later', 'success');
    expect(component.selectionMode()).toBe(false);
  });

  it('opens Create Playlist rename prompt pre-filled with capitalized query and handles Escape layering', async () => {
    const { fixture, component, root } = await renderLoaded();

    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('.bulk-create-playlist-btn button')!.click();
    fixture.detectChanges();

    const dialog = root.querySelector<HTMLElement>('ca-modal-sheet.playlist-modal dialog')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(component.newPlaylistTitle()).toBe('Grace');

    // Escape closes prompt first, keeping selection mode active
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.createPlaylistOpen()).toBe(false);
    expect(component.selectionMode()).toBe(true);

    // Second Escape exits selection mode
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.selectionMode()).toBe(false);

    // Re-open, rename, and confirm create
    component.enterSelectionMode();
    component.toggleSelectAllVideos();
    component.openCreatePlaylistPrompt();
    component.newPlaylistTitle.set('Morning Devotional');
    component.confirmCreatePlaylist();
    fixture.detectChanges();
    expect(createPlaylist).toHaveBeenCalledWith('Morning Devotional');
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[0]);
    expect(addVideoToPlaylist).toHaveBeenCalledWith('pl-new', videos[1]);
    expect(toastShow).toHaveBeenLastCalledWith('Created "Morning Devotional" with 2 videos', 'success');
    expect(component.selectionMode()).toBe(false);
  });

  it('queues and navigates via Play all button and bulk Play Now', async () => {
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const { fixture, component, root } = await renderLoaded();

    const playAllBtn = root.querySelector<HTMLButtonElement>('.play-all-btn button')!;
    playAllBtn.click();
    expect(queueSig().map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(nav).toHaveBeenCalledWith(['/watch', 'v1']);

    nav.mockClear();
    component.enterSelectionMode();
    component.toggleVideoSelection('v2');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.bulk-play-now-btn button')!.click();
    expect(queueSig().map((v) => v.id)).toEqual(['v2']);
    expect(nav).toHaveBeenCalledWith(['/watch', 'v2']);
    expect(component.selectionMode()).toBe(false);
  });

  it('renders channel · groupName before publishedAt · views without description snippet', async () => {
    const { fixture, root } = await renderLoaded();

    expect(root.querySelectorAll('app-video-watched-overlays')).toHaveLength(2);
    const meta = root.querySelector('.res-meta')!;
    const children = [...meta.children].map((el) => el.className);
    expect(children).toEqual(['res-title', 'res-channel', 'res-stats']);
    expect(root.querySelector('.res-channel')?.textContent).toContain('Grace Church · Sunday Series');
    expect(root.querySelector('.res-desc')).toBeNull();

    const moreBtn = root.querySelector<HTMLButtonElement>('.res-more-btn')!;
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

  it('renders centered spinner while loading search results', () => {
    searchVideos.mockReturnValue(new Promise(() => {}));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.centered-spinner .spinner')).not.toBeNull();
  });
});

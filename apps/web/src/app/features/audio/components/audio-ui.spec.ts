import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import {
  AudioCatalog,
  AudioEditorialCollection,
  AudioSeries,
  AudioTrack,
  UnifiedPlaylist,
} from '../models/audio.model';
import { AudioDetailRouteComponent } from '../pages/audio-detail-route.component';
import { AudioLibraryComponent } from '../pages/audio-library.component';
import { AudioSeriesDetailComponent } from '../pages/audio-series-detail.component';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';
import { UnifiedPlaylistService } from '../services/unified-playlist.service';
import { AudioFilterDraft, AudioFilterModalComponent } from './audio-filter-modal.component';
import { MiniPlayerComponent } from './mini-player.component';

function makeTrack(id: string, overrides: Partial<AudioTrack> = {}): AudioTrack {
  return {
    id,
    title: `Sermon ${id}`,
    seriesId: 'ser-1',
    seriesTitle: 'Romans Exposition',
    channelId: 'ch-1',
    channelName: 'Grace Fellowship',
    durationSeconds: 1800,
    audioUrl: `https://cdn.example.org/${id}.mp3`,
    streamUrl: `https://cdn.example.org/${id}.mp3`,
    coverUrl: `https://cdn.example.org/${id}.jpg`,
    trackNumber: 1,
    youtubeId: 'yt-12345',
    scriptureRefs: [{ book: 'Romans', chapter: 8, verseStart: 1, verseEnd: 4, label: 'Romans 8:1-4' }],
    ...overrides,
  };
}

function makeSeries(id: string, trackCount = 2, overrides: Partial<AudioSeries> = {}): AudioSeries {
  const tracks: AudioTrack[] = Array.from({ length: trackCount }, (_, idx) =>
    makeTrack(`${id}-t${idx + 1}`, {
      seriesId: id,
      seriesTitle: overrides.title ?? `Series ${id}`,
      title: `Episode ${idx + 1}`,
      trackNumber: idx + 1,
    }),
  );
  return {
    id,
    title: `Series ${id}`,
    description: 'Verse-by-verse teaching through scripture.',
    language: 'en',
    category: 'Teaching',
    channelId: 'ch-1',
    channelName: 'Grace Fellowship',
    coverUrl: `https://cdn.example.org/${id}.jpg`,
    trackCount: tracks.length,
    tracks,
    featured: true,
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function createMockAudioPlayer() {
  const currentTrack = signal<AudioTrack | null>(null);
  const queue = signal<Array<AudioTrack & { queueEntryId: string }>>([]);
  const queueIndex = signal<number>(-1);
  const isPlaying = signal<boolean>(false);
  const position = signal<number>(45);
  const duration = signal<number>(1800);
  const playbackRate = signal<number>(1);
  const repeatMode = signal<'off' | 'all' | 'one'>('off');
  const shuffleEnabled = signal<boolean>(false);
  const sleepTimerMode = signal<'off' | '15m' | '30m' | '45m' | '60m' | 'endOfTrack'>('off');
  const sleepTimerRemainingSec = signal<number>(0);
  const volume = signal<number>(1);
  const isMuted = signal<boolean>(false);
  const expanded = signal<boolean>(false);
  const activeDrawerTab = signal<'upnext' | 'scripture' | 'related' | null>(null);
  const error = signal<string | null>(null);
  const playedTrackIds = signal<Set<string>>(new Set());

  return {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    position,
    duration,
    playbackRate,
    repeatMode,
    shuffleEnabled,
    sleepTimerMode,
    sleepTimerRemainingSec,
    volume,
    isMuted,
    expanded,
    activeDrawerTab,
    error,
    playedTrackIds,
    progressPercent: () => 25,
    isTrackPlayed: (id: string) => playedTrackIds().has(id),
    playTrack: vi.fn((track: AudioTrack, q: AudioTrack[] = []) => {
      const entry = { ...track, queueEntryId: `qe-${track.id}` };
      currentTrack.set(entry);
      queue.set((q.length > 0 ? q : [track]).map((t, i) => ({ ...t, queueEntryId: `qe-${t.id}-${i}` })));
      queueIndex.set(0);
      isPlaying.set(true);
    }),
    togglePlay: vi.fn(() => isPlaying.update((v) => !v)),
    pause: vi.fn(() => isPlaying.set(false)),
    next: vi.fn(),
    previous: vi.fn(),
    seekTo: vi.fn((sec: number) => position.set(sec)),
    seekRelative: vi.fn(),
    setRate: vi.fn((r: number) => playbackRate.set(r)),
    setVolume: vi.fn((v: number) => volume.set(v)),
    toggleMute: vi.fn(() => isMuted.update((v) => !v)),
    toggleShuffle: vi.fn(() => shuffleEnabled.update((v) => !v)),
    cycleRepeatMode: vi.fn(() => {
      const next = repeatMode() === 'off' ? 'all' : repeatMode() === 'all' ? 'one' : 'off';
      repeatMode.set(next);
      return next;
    }),
    setSleepTimer: vi.fn((mode: 'off' | '15m' | '30m' | '45m' | '60m' | 'endOfTrack') => {
      sleepTimerMode.set(mode);
    }),
    reorderQueue: vi.fn(),
    removeFromQueue: vi.fn(),
    playNext: vi.fn(),
    addToQueue: vi.fn(),
    markPlayed: vi.fn((id: string) => {
      const next = new Set(playedTrackIds());
      next.add(id);
      playedTrackIds.set(next);
    }),
    stopAndDismiss: vi.fn(() => {
      currentTrack.set(null);
      expanded.set(false);
      isPlaying.set(false);
    }),
  };
}

describe('Audio Web UI Components (YouTube Music Redesign)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders AudioFilterModalComponent tap-only chips, OT/NT toggle, and applies draft', () => {
    TestBed.configureTestingModule({
      imports: [AudioFilterModalComponent],
    });
    const fixture = TestBed.createComponent(AudioFilterModalComponent);
    const comp = fixture.componentInstance;
    comp.open = true;
    comp.availableLanguages = ['en', 'ta'];
    comp.availableTopics = ['Sermons', 'Teaching'];
    comp.previewCount = 7;
    comp.ngOnChanges();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Filter Audio');
    expect(el.textContent).toContain('Show 7 results');
    expect(el.textContent?.toLowerCase()).not.toContain('speaker');

    let appliedDraft: AudioFilterDraft | null = null;
    comp.applied.subscribe((d) => (appliedDraft = d));

    comp.toggleLanguage('en');
    comp.toggleTopic('Teaching');
    comp.testament.set('ot');
    fixture.detectChanges();
    expect(el.textContent).toContain('Genesis');

    comp.toggleBook('Genesis');
    comp.applyDraft();
    expect(appliedDraft).toEqual({
      languages: ['en'],
      topics: ['Teaching'],
      books: ['Genesis'],
    });

    comp.resetDraft();
    expect(comp.activeDraftCount()).toBe(0);
  });

  it('renders AudioLibraryComponent YT Music home pills, shelves, and unified library without speaker labels', () => {
    const s1 = makeSeries('ser-1', 3, { title: 'Romans Teaching', category: 'Teaching', featured: true });
    const s2 = makeSeries('ser-2', 2, { title: 'Sunday Sermons', category: 'Sermons', featured: false });
    const catalog = signal<AudioCatalog | null>({
      series: [s1, s2],
      featured: [s1],
      collections: [],
      categories: ['Teaching', 'Sermons'],
    });
    const seriesList = signal<AudioSeries[]>([s1, s2]);
    const mockPlayer = createMockAudioPlayer();

    const playlists = signal<UnifiedPlaylist[]>([
      {
        id: 'pl-1',
        title: 'Morning Devotions',
        description: null,
        itemCount: 1,
        updatedAt: Date.now(),
        items: [
          {
            id: 'pli-1',
            position: 0,
            mediaType: 'audio',
            itemId: s1.tracks[0].id,
            title: s1.tracks[0].title,
            track: s1.tracks[0],
          },
        ],
      },
    ]);

    TestBed.configureTestingModule({
      imports: [AudioLibraryComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AudioLibraryService,
          useValue: {
            seriesList,
            catalog,
            loading: signal(false),
            error: signal<string | null>(null),
            loadCatalog: vi.fn(async () => seriesList()),
            search: vi.fn(async () => ({ series: [s1], tracks: s1.tracks })),
          },
        },
        { provide: AudioPlayerService, useValue: mockPlayer },
        {
          provide: UnifiedPlaylistService,
          useValue: {
            playlists,
            loading: signal(false),
            loadPlaylists: vi.fn(async () => playlists()),
            deletePlaylist: vi.fn(async () => {}),
          },
        },
        {
          provide: ChannelService,
          useValue: {
            subscribedIds: signal<string[]>(['ch-1']),
            subscribedChannels: signal([{ id: 'ch-1', title: 'Grace Fellowship', avatarUrl: '' }]),
          },
        },
        {
          provide: VideoLibraryService,
          useValue: {
            audioHistory: signal([
              {
                trackId: s1.tracks[0].id,
                title: s1.tracks[0].title,
                seriesId: s1.id,
                seriesTitle: s1.title,
                progressSeconds: 600,
                durationSeconds: 1800,
                playedAt: Date.now(),
                track: s1.tracks[0] as unknown as Record<string, unknown>,
              },
            ]),
            likedAudioIds: signal<string[]>([s1.tracks[0].id]),
            audioListenLater: signal<Array<Record<string, unknown>>>([]),
            isLiked: vi.fn(() => false),
            isInWatchLater: vi.fn(() => false),
            toggleLike: vi.fn(() => true),
            toggleWatchLater: vi.fn(() => true),
            recordAudioHistory: vi.fn(),
            clearAudioHistory: vi.fn(),
          },
        },
        {
          provide: HeaderSearchService,
          useValue: { register: vi.fn(() => () => {}) },
        },
        {
          provide: ToastService,
          useValue: { show: vi.fn() },
        },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: signal(null),
            sessionExpired: signal(false),
            sessionNeedsSignIn: signal(false),
          },
        },
        ContentPreferencesService,
      ],
    });

    const fixture = TestBed.createComponent(AudioLibraryComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('All');
    expect(text).toContain('Following');
    expect(text).toContain('Sermons');
    expect(text).toContain('Teaching');
    expect(text).toContain('Songs');
    expect(text).toContain('Library');
    expect(text).toContain('Listen again');
    expect(text).toContain('Quick picks');
    expect(text).toContain('From followed channels');
    expect(text).toContain('Featured series');
    expect(text.toLowerCase()).not.toContain('speaker');

    // Switch to Library view
    fixture.componentInstance.selectView('library');
    fixture.detectChanges();
    const libText = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(libText).toContain('Your Library');
    expect(libText).toContain('Liked');
    expect(libText).toContain('Watch Later');
    expect(libText).toContain('History');
    expect(libText).toContain('Your Playlists');
    expect(libText).toContain('Morning Devotions');
    expect(libText).toContain('Followed Channels');
    expect(libText).not.toContain('Downloads');

    // Apply filters and verify removable active chips
    fixture.componentInstance.applyFilters({ languages: ['en'], topics: ['Teaching'], books: [] });
    fixture.detectChanges();
    expect(fixture.componentInstance.activeFilterCount()).toBe(2);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Clear all');
  });

  it('shows inline track filter in AudioSeriesDetailComponent ONLY when > 12 tracks', async () => {
    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'ser-short' }));
    const shortSeries = makeSeries('ser-short', 5);
    const longSeries = makeSeries('ser-long', 14);
    const mockPlayer = createMockAudioPlayer();

    const fetchSeries = vi.fn(async (id: string) =>
      id === 'ser-long' ? longSeries : shortSeries,
    );

    TestBed.configureTestingModule({
      imports: [AudioSeriesDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: AudioLibraryService, useValue: { fetchSeries } },
        { provide: AudioPlayerService, useValue: mockPlayer },
        {
          provide: VideoLibraryService,
          useValue: {
            isSavedAudioSeries: vi.fn(() => false),
            toggleSavedAudioSeries: vi.fn(() => true),
            isLiked: vi.fn(() => false),
            isInWatchLater: vi.fn(() => false),
            toggleLike: vi.fn(() => true),
            toggleWatchLater: vi.fn(() => true),
            recordAudioHistory: vi.fn(),
          },
        },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.inline-filter')).toBeNull();
    expect(el.textContent?.toLowerCase()).not.toContain('speaker');

    // Load long series (> 12 tracks)
    paramMap$.next(convertToParamMap({ id: 'ser-long' }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.inline-filter')).not.toBeNull();
    fixture.componentInstance.trackFilter.set('Episode 14');
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredTracks().length).toBe(1);
    expect(fixture.componentInstance.filteredTracks()[0].title).toBe('Episode 14');
  });

  it('renders MiniPlayerComponent global bar + Full Player with Audio|Video toggle and UP NEXT|SCRIPTURE|RELATED tabs', () => {
    const track = makeTrack('t-1', { youtubeId: 'yt-999' });
    const relatedTrack = makeTrack('t-2', { title: 'Related Episode 2' });
    const mockPlayer = createMockAudioPlayer();
    mockPlayer.playTrack(track, [track, relatedTrack]);

    TestBed.configureTestingModule({
      imports: [MiniPlayerComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AudioPlayerService, useValue: mockPlayer },
        {
          provide: AudioLibraryService,
          useValue: {
            seriesList: signal([makeSeries('ser-1', 2, { tracks: [track, relatedTrack] })]),
          },
        },
        {
          provide: VideoLibraryService,
          useValue: {
            isLiked: vi.fn(() => false),
            isInWatchLater: vi.fn(() => false),
            toggleLike: vi.fn(() => true),
            toggleWatchLater: vi.fn(() => true),
          },
        },
        {
          provide: ReaderAppearanceService,
          useValue: { primaryBibleVersion: signal('kjv') },
        },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(MiniPlayerComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.mini-player')).not.toBeNull();
    expect(el.textContent).toContain('Sermon t-1');

    // Open full player
    fixture.componentInstance.openFullPlayer('upnext');
    fixture.detectChanges();

    expect(el.querySelector('.fp-shell')).not.toBeNull();
    expect(el.textContent).toContain('Audio');
    expect(el.textContent).toContain('Video');
    expect(el.textContent).toContain('UP NEXT');
    expect(el.textContent).toContain('SCRIPTURE');
    expect(el.textContent).toContain('RELATED');
    expect(el.textContent).toContain('Watch Later');
    expect(el.textContent?.toLowerCase()).not.toContain('speaker');

    // Switch to SCRIPTURE tab
    fixture.componentInstance.selectTab('scripture');
    fixture.detectChanges();
    expect(el.textContent).toContain('Romans 8:1-4');
    expect(el.textContent).toContain('Read in Bible');

    // Switch to RELATED tab
    fixture.componentInstance.selectTab('related');
    fixture.detectChanges();
    expect(el.textContent).toContain('Related Episode 2');

    // Switch to Video pauses audio & navigates to /watch/:youtubeId
    fixture.componentInstance.switchToVideo(track);
    expect(mockPlayer.pause).toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith(['/watch', 'yt-999'], { queryParams: { t: 45 } });
  });

  it('renders AudioDetailRouteComponent for track, channel, and collection routes', async () => {
    const t = makeTrack('t-detail', { title: 'Standalone Message' });
    const col: AudioEditorialCollection = {
      id: 'col-1',
      title: 'Featured Collection',
      subtitle: 'Curated teachings',
      series: [makeSeries('ser-c1', 1)],
      tracks: [t],
    };
    const mockPlayer = createMockAudioPlayer();

    TestBed.configureTestingModule({
      imports: [AudioDetailRouteComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { kind: 'collection' },
              queryParamMap: convertToParamMap({}),
            },
            paramMap: of(convertToParamMap({ id: 'col-1' })),
          },
        },
        {
          provide: AudioLibraryService,
          useValue: {
            fetchTrack: vi.fn(async () => t),
            fetchChannelAudio: vi.fn(async () => ({ series: [makeSeries('ser-1', 1)], tracks: [t] })),
            fetchCollection: vi.fn(async () => col),
          },
        },
        { provide: AudioPlayerService, useValue: mockPlayer },
        {
          provide: VideoLibraryService,
          useValue: {
            isLiked: vi.fn(() => false),
            toggleLike: vi.fn(() => true),
          },
        },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(AudioDetailRouteComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Featured Collection');
    expect(text).toContain('Standalone Message');
    expect(text.toLowerCase()).not.toContain('speaker');
  });
});

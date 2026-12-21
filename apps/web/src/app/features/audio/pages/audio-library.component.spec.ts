import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { Channel } from '../../channels/models/channel.model';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { AudioSeries, AudioTrack } from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';
import { AudioLibraryComponent } from './audio-library.component';

function makeSeries(overrides: Partial<AudioSeries> = {}): AudioSeries {
  return {
    id: 'series-1',
    title: 'Foundations of Faith',
    description: 'Core teaching',
    speaker: 'Speaker A',
    trackCount: 5,
    category: 'Foundations',
    language: 'en',
    tracks: [],
    ...overrides,
  };
}

function makeChannel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'ch-1',
    title: 'Grace Channel',
    avatarUrl: '',
    bannerUrl: '',
    description: '',
    language: 'en',
    subscriberCount: 1000,
    videoCount: 50,
    hasShorts: false,
    isActive: true,
    isSubscribed: true,
    ...overrides,
  };
}

describe('AudioLibraryComponent', () => {
  let fixture: ComponentFixture<AudioLibraryComponent>;
  let component: AudioLibraryComponent;

  const seriesList = signal<AudioSeries[]>([]);
  const loading = signal(false);
  const error = signal<string | null>(null);
  const searchCatalog = vi.fn<
    (q: string, limit?: number) => Promise<AudioSeries[]>
  >();

  const subscribedIds = signal<string[]>([]);
  const channels = signal<Channel[]>([]);
  const preferredLanguages = signal<string[]>(['All']);
  const currentProfileHistory = signal<{ video: { id: string; channelId: string } }[]>([]);

  const currentTrack = signal<AudioTrack | null>(null);
  const isPlaying = signal(false);
  const progressPercent = signal(0);
  const togglePlay = vi.fn();

  beforeEach(async () => {
    seriesList.set([]);
    loading.set(false);
    error.set(null);
    searchCatalog.mockReset().mockResolvedValue([]);
    subscribedIds.set([]);
    channels.set([]);
    preferredLanguages.set(['All']);
    currentProfileHistory.set([]);
    currentTrack.set(null);
    isPlaying.set(false);
    progressPercent.set(0);
    togglePlay.mockReset();

    await TestBed.configureTestingModule({
      imports: [AudioLibraryComponent],
      providers: [
        provideRouter([]),
        {
          provide: AudioLibraryService,
          useValue: {
            seriesList,
            loading,
            error,
            loadCatalog: vi.fn().mockResolvedValue(undefined),
            searchCatalog,
          },
        },
        {
          provide: AudioPlayerService,
          useValue: {
            currentTrack,
            isPlaying,
            progressPercent,
            togglePlay,
          },
        },
        {
          provide: ChannelService,
          useValue: {
            subscribedIds,
            channels,
          },
        },
        {
          provide: VideoLibraryService,
          useValue: {
            currentProfileHistory,
          },
        },
        {
          provide: ContentPreferencesService,
          useValue: {
            preferredLanguages,
          },
        },
        {
          provide: ScreenClassService,
          useValue: {
            isCompact: signal(false),
          },
        },
        {
          provide: HeaderSearchService,
          useValue: {
            register: () => () => {},
          },
        },
        {
          provide: WebAnalyticsService,
          useValue: {
            trackFeatureAction: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AudioLibraryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shows Follow channels CTA linking to /channels when YouTube has no subscribed series', () => {
    seriesList.set([
      makeSeries({
        id: 'yt-unsub',
        title: 'Unsubscribed Series',
        category: 'youtube',
        channelId: 'ch-999',
        channelName: 'Other Channel',
      }),
    ]);
    subscribedIds.set([]);
    fixture.detectChanges();

    const cta = (fixture.nativeElement as HTMLElement).querySelector(
      'a.follow-channels-cta',
    ) as HTMLAnchorElement | null;
    expect(cta).not.toBeNull();
    expect(cta?.textContent?.trim()).toBe('Follow channels');
    expect(cta?.getAttribute('href')).toBe('/channels');
  });

  it('filters YouTube series by subscribed channelId or channelName', () => {
    channels.set([
      makeChannel({ id: 'ch-1', title: 'Grace Channel' }),
      makeChannel({ id: 'ch-2', title: 'Truth Channel' }),
    ]);
    subscribedIds.set(['ch-1', 'Hope Ministries']);
    seriesList.set([
      makeSeries({
        id: 's-by-id',
        title: 'By ID',
        category: 'youtube',
        channelId: 'ch-1',
        channelName: 'Something Else',
      }),
      makeSeries({
        id: 's-by-name',
        title: 'By Name',
        category: 'youtube',
        channelId: 'other-id',
        channelName: 'Grace Channel',
      }),
      makeSeries({
        id: 's-by-direct-name',
        title: 'By Direct Name',
        category: 'youtube',
        channelId: 'other-2',
        channelName: 'Hope Ministries',
      }),
      makeSeries({
        id: 's-unsub',
        title: 'Unsubscribed',
        category: 'youtube',
        channelId: 'ch-2',
        channelName: 'Truth Channel',
      }),
    ]);
    fixture.detectChanges();

    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      's-by-id',
      's-by-name',
      's-by-direct-name',
    ]);
  });

  it('sorts YouTube series by For You, Most Tracks, Newest, and A–Z', () => {
    channels.set([
      makeChannel({ id: 'ch-a', title: 'Alpha', language: 'en' }),
      makeChannel({ id: 'ch-b', title: 'Beta', language: 'en' }),
    ]);
    subscribedIds.set(['ch-a', 'ch-b']);
    currentProfileHistory.set([
      { video: { id: 'v1', channelId: 'ch-b' } },
      { video: { id: 'v2', channelId: 'ch-b' } },
    ]);
    seriesList.set([
      makeSeries({
        id: 's-alpha',
        title: 'Zebra Series',
        category: 'youtube',
        channelId: 'ch-a',
        trackCount: 30,
        latestPublishedAt: '2025-01-01T00:00:00Z',
      }),
      makeSeries({
        id: 's-beta',
        title: 'Apple Series',
        category: 'youtube',
        channelId: 'ch-b',
        trackCount: 10,
        latestPublishedAt: '2026-06-01T00:00:00Z',
      }),
    ]);
    fixture.detectChanges();

    // Default: For You (ch-b has more watch history)
    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      's-beta',
      's-alpha',
    ]);

    component.sortBy.set('most_tracks');
    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      's-alpha',
      's-beta',
    ]);

    component.sortBy.set('newest');
    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      's-beta',
      's-alpha',
    ]);

    component.sortBy.set('az');
    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      's-beta',
      's-alpha',
    ]);
  });

  it('shows Archive category quick chips, grouped preview sections with See All, and In Progress filter', () => {
    seriesList.set([
      makeSeries({ id: 'arc-1', title: 'Genesis Survey', category: 'Bible Survey' }),
      makeSeries({ id: 'arc-2', title: 'Core Truths', category: 'Foundations' }),
      makeSeries({ id: 'arc-3', title: 'Romans Deep Dive', category: 'Verse By Verse' }),
    ]);
    currentTrack.set({
      id: 't-1',
      seriesId: 'arc-2',
      seriesTitle: 'Core Truths',
      title: 'Lesson 1',
      speaker: 'Speaker A',
      durationSeconds: 1800,
      audioUrl: 'https://example.com/1.mp3',
    });

    component.setFormat('archive');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const text = root.textContent ?? '';
    expect(text).toContain('Bible Survey');
    expect(text).toContain('Foundations');
    expect(text).toContain('Verse By Verse');
    expect(text).toContain('See All');
    expect(component.archiveSections().length).toBe(3);

    // Click See All on first section (Bible Survey)
    const seeAllBtn = root.querySelector('.see-all-btn') as HTMLButtonElement;
    seeAllBtn.click();
    fixture.detectChanges();

    expect(component.selectedCategory()).toBe('Bible Survey');
    expect(component.displayedSeries().map((s) => s.id)).toEqual(['arc-1']);

    // Reset category and toggle In Progress
    component.selectCategory('All');
    component.toggleInProgress();
    fixture.detectChanges();

    expect(component.displayedSeries().map((s) => s.id)).toEqual(['arc-2']);
  });

  it('renders app-group-avatar when series has groupIconName and no coverUrl', () => {
    seriesList.set([
      makeSeries({
        id: 'grp-1',
        title: 'Grouped Series',
        category: 'Foundations',
        coverUrl: undefined,
        groupIconName: 'church',
        groupIconColor: 'accent',
      }),
    ]);
    component.setFormat('archive');
    fixture.detectChanges();

    const avatar = (fixture.nativeElement as HTMLElement).querySelector(
      'app-group-avatar',
    );
    expect(avatar).not.toBeNull();
  });

  it('wires debounced searchCatalog so track-level matches surface their parent series', async () => {
    vi.useFakeTimers();
    const matchedSeries = makeSeries({
      id: 'track-match-series',
      title: 'Hidden Series Name',
      speaker: 'Unknown Speaker',
      category: 'Foundations',
      tracks: [
        {
          id: 't-match',
          title: 'Grace Abounds',
          seriesId: 'track-match-series',
          seriesTitle: 'Hidden Series Name',
          speaker: 'Unknown Speaker',
          durationSeconds: 1200,
          audioUrl: 'https://example.com/grace.mp3',
        },
      ],
    });
    seriesList.set([
      makeSeries({
        id: 'track-match-series',
        title: 'Hidden Series Name',
        speaker: 'Unknown Speaker',
        category: 'Foundations',
        tracks: [],
      }),
    ]);
    searchCatalog.mockResolvedValue([matchedSeries]);

    component.setFormat('archive');
    component.search.set('Grace Abounds');
    fixture.detectChanges();

    // Debounced: not called immediately
    expect(searchCatalog).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(350);
    await Promise.resolve();
    fixture.detectChanges();

    expect(searchCatalog).toHaveBeenCalledWith('Grace Abounds');
    expect(component.displayedSeries().map((s) => s.id)).toEqual([
      'track-match-series',
    ]);
  });

  it('renders Continue Listening card with cover art and playback progress bar', () => {
    currentTrack.set({
      id: 't-now',
      seriesId: 's-1',
      seriesTitle: 'Daily Walk',
      title: 'Walking in Light',
      speaker: 'Speaker B',
      durationSeconds: 600,
      audioUrl: 'https://example.com/track.mp3',
      coverUrl: 'https://example.com/cover.jpg',
    });
    progressPercent.set(42);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const coverImg = root.querySelector('.continue-cover') as HTMLImageElement | null;
    expect(coverImg).not.toBeNull();
    expect(coverImg?.getAttribute('src')).toBe('https://example.com/cover.jpg');

    const progressBar = root.querySelector(
      '.continue-progress-track[role="progressbar"]',
    );
    expect(progressBar?.getAttribute('aria-valuenow')).toBe('42');

    const fill = root.querySelector('.continue-progress-fill') as HTMLElement | null;
    expect(fill?.style.width).toBe('42%');
  });
});

describe('AudioLibraryService.searchCatalog', () => {
  let service: AudioLibraryService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AudioLibraryService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('calls GET /api/audio/search with q and limit query params', async () => {
    const mockResult = [makeSeries({ id: 'found-1', title: 'Found Series' })];
    const promise = service.searchCatalog('grace', 10);

    const req = httpMock.expectOne((r) =>
      r.url.includes('/api/audio/search?q=grace&limit=10'),
    );
    expect(req.request.method).toBe('GET');
    req.flush({ data: mockResult });

    const results = await promise;
    expect(results).toEqual(mockResult);
  });
});

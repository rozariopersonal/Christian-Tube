import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AudioSeries, AudioTrack } from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';
import { AudioSeriesDetailComponent } from './audio-series-detail.component';

function makeTrack(overrides: Partial<AudioTrack> = {}): AudioTrack {
  return {
    id: 't-1',
    seriesId: 's-1',
    seriesTitle: 'Foundations',
    title: 'Grace Alone',
    speaker: 'Speaker A',
    durationSeconds: 185,
    audioUrl: 'https://example.com/1.mp3',
    ...overrides,
  };
}

function makeSeries(overrides: Partial<AudioSeries> = {}): AudioSeries {
  return {
    id: 's-1',
    title: 'Foundations',
    description: 'Core teaching series',
    speaker: 'Speaker A',
    trackCount: 1,
    totalTracks: 1,
    hasMore: false,
    category: 'Foundations',
    language: 'en',
    tracks: [makeTrack()],
    ...overrides,
  };
}

describe('AudioSeriesDetailComponent', () => {
  let fixture: ComponentFixture<AudioSeriesDetailComponent>;
  let component: AudioSeriesDetailComponent;

  const fetchSeriesPage = vi.fn<
    (id: string, page?: number, pageSize?: number, sort?: string, q?: string) => Promise<AudioSeries | null>
  >();
  const playNow = vi.fn();
  const currentTrack = signal<AudioTrack | null>(null);
  const isPlaying = signal(false);

  beforeEach(async () => {
    fetchSeriesPage.mockReset();
    playNow.mockReset();
    currentTrack.set(null);
    isPlaying.set(false);

    await TestBed.configureTestingModule({
      imports: [AudioSeriesDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 's-1' })),
          },
        },
        {
          provide: AudioLibraryService,
          useValue: {
            fetchSeriesPage,
          },
        },
        {
          provide: AudioPlayerService,
          useValue: {
            currentTrack,
            isPlaying,
            position: signal(0),
            playTrack: vi.fn(),
            playNow,
            playNext: vi.fn(),
            addToQueue: vi.fn(),
            updateQueueForSeries: vi.fn(),
            getSavedPosition: vi.fn(() => 0),
            getRemainingSeconds: vi.fn(() => 0),
            getTrackProgress: vi.fn(() => 0),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('shows skeleton while loading and ca-error-state on failure', async () => {
    let rejectFn!: (err: Error) => void;
    fetchSeriesPage.mockImplementation(
      () =>
        new Promise((_res, rej) => {
          rejectFn = rej;
        }),
    );

    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('ca-skeleton')).not.toBeNull();

    rejectFn(new Error('Network down'));
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(root.querySelector('ca-error-state')).not.toBeNull();
  });

  it('renders hero cover fallback, Play Now quick button, and duration clock badge', async () => {
    const track = makeTrack();
    fetchSeriesPage.mockResolvedValue(
      makeSeries({ coverUrl: undefined, channelThumbnail: undefined, tracks: [track] }),
    );

    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.hero-cover-fallback')).not.toBeNull();
    expect(root.querySelector('.track-duration-badge')?.textContent).toContain('3:05');

    const playNowBtn = root.querySelector('button[aria-label="Play Now: Grace Alone"]') as HTMLButtonElement | null;
    expect(playNowBtn).not.toBeNull();
    playNowBtn?.click();
    expect(playNow).toHaveBeenCalledWith(track);
  });

  it('renders ca-empty-state when searchQuery matches 0 tracks', async () => {
    fetchSeriesPage.mockResolvedValue(makeSeries({ tracks: [] }));

    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    component.searchQuery.set('nonexistent');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const empty = root.querySelector('ca-empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain('No matching tracks');
  });

  it('appends the next page and stops loading when the series is complete', async () => {
    const first = makeTrack();
    const second = makeTrack({ id: 't-2' });
    fetchSeriesPage
      .mockResolvedValueOnce(makeSeries({ tracks: [first], hasMore: true }))
      .mockResolvedValueOnce(makeSeries({ tracks: [second], hasMore: false }));
    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await component.loadMore();
    expect(fetchSeriesPage).toHaveBeenLastCalledWith('s-1', 2, 50, 'newest', '');
    expect(component.series()?.tracks).toEqual([first, second]);
    expect(component.loadingMore()).toBe(false);
    await component.loadMore();
    expect(fetchSeriesPage).toHaveBeenCalledTimes(2);
  });

  it('expands the playback queue in the background without duplicate tracks', async () => {
    const first = makeTrack();
    const second = makeTrack({ id: 't-2' });
    fetchSeriesPage
      .mockResolvedValueOnce(makeSeries({ tracks: [first], hasMore: true }))
      .mockResolvedValueOnce(makeSeries({ tracks: [first, second], hasMore: false }));
    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    const player = TestBed.inject(AudioPlayerService);
    component.playAll();
    await vi.waitFor(() => expect(player.updateQueueForSeries).toHaveBeenCalledWith('s-1', [first, second]));
    expect(player.playTrack).toHaveBeenCalledWith(first, [first]);
  });

  it('delegates track actions and ignores videos without a link', async () => {
    const track = makeTrack();
    fetchSeriesPage.mockResolvedValue(makeSeries({ tracks: [track] }));
    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    const player = TestBed.inject(AudioPlayerService);
    component.playTrack(track);
    component.playNext(track);
    component.addToQueue(track);
    component.watchVideo(track);
    expect(player.playTrack).toHaveBeenCalledWith(track, [track]);
    expect(player.playNext).toHaveBeenCalledWith(track);
    expect(player.addToQueue).toHaveBeenCalledWith(track);
  });

  it('renders a resumable track with artwork and video actions and expands long descriptions', async () => {
    const track = makeTrack({
      thumbnailUrl: 'https://example.com/thumb.jpg',
      publishedAt: '2025-01-20',
      youtubeVideoId: 'video-1',
    });
    fetchSeriesPage.mockResolvedValue(makeSeries({
      coverUrl: 'https://example.com/cover.jpg',
      description: 'A long description. '.repeat(30),
      tracks: [track],
    }));
    const player = TestBed.inject(AudioPlayerService);
    vi.mocked(player.getSavedPosition).mockReturnValue(30);
    vi.mocked(player.getRemainingSeconds).mockReturnValue(155);
    vi.mocked(player.getTrackProgress).mockReturnValue(16);
    currentTrack.set(track);
    isPlaying.set(true);
    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.hero-cover')?.getAttribute('src')).toContain('cover.jpg');
    expect(root.querySelector('.track-thumb')).not.toBeNull();
    expect(root.querySelector('.track-remaining')?.textContent).toContain('2:35');
    expect(root.querySelector('.resume-bar-fill')).not.toBeNull();
    expect(root.querySelector('[aria-label="Watch Video: Grace Alone"]')).not.toBeNull();
    (root.querySelector('.desc-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('.desc-toggle')?.getAttribute('aria-expanded')).toBe('true');
    root.querySelector('.hero-cover')?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(root.querySelector('.hero-cover-fallback')).not.toBeNull();
  });

  it('shows a retry for an unknown series and an empty state for a series without tracks', async () => {
    fetchSeriesPage.mockResolvedValueOnce(null).mockResolvedValueOnce(makeSeries({ tracks: [] }));
    fixture = TestBed.createComponent(AudioSeriesDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Audio series not found.');
    component.retryLoad();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No tracks in this series yet.');
  });
});

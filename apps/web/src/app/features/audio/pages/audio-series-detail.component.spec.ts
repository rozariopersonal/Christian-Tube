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
});

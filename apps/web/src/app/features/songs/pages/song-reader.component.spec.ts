import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { Song, formatSongShareText } from '../models/song.model';
import { SongsService } from '../services/songs.service';
import { SongReaderComponent } from './song-reader.component';

const SAMPLE_SONG: Song = {
  id: 'song-1',
  title: 'தமிழ் பாடல்',
  titleRoman: 'Tamil Paadal',
  author: 'John Doe',
  collection: 'Hymns',
  language: 'ta',
  verses: ['முதல் சரணம்', 'இரண்டாம் சரணம்'],
  versesRoman: ['Muthal saranam', ''],
};

describe('formatSongShareText', () => {
  it('formats native title, attribution, stanzas, and link', () => {
    expect(formatSongShareText(SAMPLE_SONG, 'https://example.com/song/song-1')).toBe(
      [
        'தமிழ் பாடல் — John Doe',
        '',
        'முதல் சரணம்\n\nஇரண்டாம் சரணம்',
        '',
        'https://example.com/song/song-1',
      ].join('\n'),
    );
  });

  it('uses romanized title/verses with fallback to native for empty entries', () => {
    expect(
      formatSongShareText(SAMPLE_SONG, 'https://example.com/song/song-1', true),
    ).toBe(
      [
        'Tamil Paadal — John Doe',
        '',
        'Muthal saranam\n\nஇரண்டாம் சரணம்',
        '',
        'https://example.com/song/song-1',
      ].join('\n'),
    );
  });

  it('falls back to collection and fallbackAttribution, and omits empty stanzas', () => {
    const emptyVersesSong: Song = {
      id: 'song-2',
      title: 'Grace Alone',
      collection: 'Classic',
      language: 'en',
      verses: ['   '],
      versesRoman: [],
    };
    expect(
      formatSongShareText(emptyVersesSong, 'https://example.com/song/song-2'),
    ).toBe('Grace Alone — Classic\n\nhttps://example.com/song/song-2');
    expect(
      formatSongShareText(
        { ...emptyVersesSong, collection: undefined },
        'https://example.com/song/song-2',
        false,
        'ChristianTube',
      ),
    ).toBe('Grace Alone — ChristianTube\n\nhttps://example.com/song/song-2');
  });
});

describe('SongReaderComponent', () => {
  let fixture: ComponentFixture<SongReaderComponent>;
  let songsService: SongsService;
  let appearance: ReaderAppearanceService;
  let toast: CaToastService;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  async function setup(routeId = 'song-1'): Promise<void> {
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: routeId }));
    await TestBed.configureTestingModule({
      imports: [SongReaderComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            snapshot: { paramMap: convertToParamMap({ id: routeId }) },
          },
        },
      ],
    }).compileComponents();

    songsService = TestBed.inject(SongsService);
    appearance = TestBed.inject(ReaderAppearanceService);
    toast = TestBed.inject(CaToastService);
  }

  function restoreNavigator(): void {
    if (originalShare) {
      Object.defineProperty(navigator, 'share', originalShare);
    } else {
      delete (navigator as { share?: unknown }).share;
    }
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  }

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    restoreNavigator();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(SongReaderComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('persists showRoman to localStorage and restores it on reload', async () => {
    localStorage.setItem('song_show_transliteration', '1');
    await setup();
    vi.spyOn(songsService, 'getSong').mockResolvedValue(SAMPLE_SONG);

    await mount();

    expect(fixture.componentInstance.showRoman()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent?.trim()).toBe(
      'Tamil Paadal',
    );

    fixture.componentInstance.toggleRoman();
    fixture.detectChanges();

    expect(fixture.componentInstance.showRoman()).toBe(false);
    expect(localStorage.getItem('song_show_transliteration')).toBe('0');
  });

  it('binds fontFamily, fontSize, lineHeight, letterSpacing, fontWeight, and fontStyle on stanza text', async () => {
    await setup();
    vi.spyOn(songsService, 'getSong').mockResolvedValue(SAMPLE_SONG);
    appearance.setFont('system-serif');
    appearance.setFontSize(22);
    appearance.setLineHeight(1.9);
    appearance.setLetterSpacing(0.04);
    appearance.setBold(true);
    appearance.setItalic(true);

    await mount();

    const stanza = (fixture.nativeElement as HTMLElement).querySelector(
      '.stanza-text',
    ) as HTMLElement;
    expect(stanza.style.fontFamily).toContain('Georgia');
    expect(stanza.style.fontSize).toBe('22px');
    expect(stanza.style.lineHeight).toBe('1.9');
    expect(stanza.style.letterSpacing).toBe('0.04em');
    expect(stanza.style.fontWeight).toBe('700');
    expect(stanza.style.fontStyle).toBe('italic');

    appearance.setBold(false);
    appearance.setItalic(false);
    fixture.detectChanges();
    expect(stanza.style.fontWeight).toBe('400');
    expect(stanza.style.fontStyle).toBe('normal');
  });

  it('shares via navigator.share when available', async () => {
    await setup();
    vi.spyOn(songsService, 'getSong').mockResolvedValue(SAMPLE_SONG);
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareMock,
    });

    await mount();

    const shareBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.share-btn button',
    ) as HTMLButtonElement;
    shareBtn.click();
    await Promise.resolve();

    expect(shareMock).toHaveBeenCalledOnce();
    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: SAMPLE_SONG.title,
        text: expect.stringContaining('தமிழ் பாடல் — John Doe'),
      }),
    );
  });

  it('falls back to clipboard and toast when navigator.share is unavailable', async () => {
    await setup();
    vi.spyOn(songsService, 'getSong').mockResolvedValue(SAMPLE_SONG);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const toastSpy = vi.spyOn(toast, 'show');

    await mount();

    await fixture.componentInstance.shareSong();

    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0][0]).toContain('தமிழ் பாடல் — John Doe');
    expect(toastSpy).toHaveBeenCalledWith('Song copied to clipboard', 'success');
  });

  it('shows Retry and Browse Songbook actions on load failure and retries cleanly', async () => {
    await setup();
    const getSongSpy = vi
      .spyOn(songsService, 'getSong')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(SAMPLE_SONG);

    await mount();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Network down');
    const browseLink = root.querySelector('a[href="/songs"]');
    expect(browseLink?.textContent).toContain('Browse Songbook');

    const retryBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry'),
    )!;
    retryBtn.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('h1')?.textContent?.trim()).toBe(SAMPLE_SONG.title);
    });
    expect(getSongSpy).toHaveBeenCalledTimes(2);
  });

  it('disables font stepper buttons at min/max bounds and exposes aria-pressed on roman toggle', async () => {
    await setup();
    vi.spyOn(songsService, 'getSong').mockResolvedValue(SAMPLE_SONG);
    appearance.setFontSize(13);

    await mount();

    const root = fixture.nativeElement as HTMLElement;
    const decBtn = root.querySelector('button[aria-label="Decrease font size"]') as HTMLButtonElement;
    const incBtn = root.querySelector('button[aria-label="Increase font size"]') as HTMLButtonElement;
    expect(decBtn.disabled).toBe(true);
    expect(incBtn.disabled).toBe(false);

    appearance.setFontSize(28);
    fixture.detectChanges();
    expect(decBtn.disabled).toBe(false);
    expect(incBtn.disabled).toBe(true);

    const romanBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Romanized'),
    ) as HTMLButtonElement;
    expect(romanBtn.getAttribute('aria-pressed')).toBe('false');
    romanBtn.click();
    fixture.detectChanges();
    expect(romanBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('reloads when route paramMap emits a new song id while mounted', async () => {
    const secondSong: Song = {
      id: 'song-2',
      title: 'Second Hymn',
      language: 'en',
      verses: ['Verse one of second hymn'],
      versesRoman: [],
    };
    await setup('song-1');
    const getSongSpy = vi
      .spyOn(songsService, 'getSong')
      .mockImplementation(async (id: string) => (id === 'song-2' ? secondSong : SAMPLE_SONG));

    await mount();
    expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe(SAMPLE_SONG.title);

    paramMap$.next(convertToParamMap({ id: 'song-2' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe('Second Hymn');
    });
    expect(getSongSpy).toHaveBeenCalledWith('song-1');
    expect(getSongSpy).toHaveBeenCalledWith('song-2');
  });
});

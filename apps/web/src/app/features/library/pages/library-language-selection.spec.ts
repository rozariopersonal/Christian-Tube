import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { ArticlesService } from '../../articles/services/articles.service';
import { BooksService } from '../../books/services/books.service';
import { SongsService } from '../../songs/services/songs.service';
import { LibraryHubComponent } from './library-hub.component';

function createMocks(overrides?: {
  preferredLanguages?: string[];
  books?: Array<{ id: string; title: string; author: string; coverFile?: string; lang?: string }>;
  booksError?: string | null;
  booksLoading?: boolean;
  recentBooks?: Array<{
    bookId: string;
    title: string;
    author: string;
    coverFile?: string;
    chapterIndex: number;
    totalChapters: number;
    updatedAt: string;
  }>;
  progressMap?: Record<string, {
    bookId: string;
    title: string;
    author: string;
    coverFile?: string;
    chapterIndex: number;
    totalChapters: number;
    updatedAt: string;
  }>;
  songs?: Array<{ id: string; title: string; language: string; verses: string[]; versesRoman: string[] }>;
  songsError?: string | null;
  songsLoading?: boolean;
  articles?: Array<{ id: string; title: string; date: string; lang: string }>;
  articlesError?: string | null;
  articlesLoading?: boolean;
}) {
  const booksLoadCatalog = vi.fn(() => Promise.resolve());
  const songsLoadCatalog = vi.fn(() => Promise.resolve());
  const articlesLoadIndex = vi.fn(() => Promise.resolve());
  const preferredLanguages = signal(overrides?.preferredLanguages ?? ['All']);

  const booksService = {
    loading: signal(overrides?.booksLoading ?? false),
    error: signal<string | null>(overrides?.booksError ?? null),
    catalog: signal(overrides?.books ?? []),
    progressMap: signal(overrides?.progressMap ?? {}),
    recentBooks: () => overrides?.recentBooks ?? [],
    loadCatalog: booksLoadCatalog,
    inferBookLanguage: (id: string, lang?: string) => {
      if (lang) return lang.toLowerCase();
      if (id.startsWith('ta_')) return 'ta';
      return 'en';
    },
    coverUrls: (file?: string) => (file ? [`https://cdn.example.com/books/covers/${file}`] : []),
  };

  const songsService = {
    loading: signal(overrides?.songsLoading ?? false),
    error: signal<string | null>(overrides?.songsError ?? null),
    songs: signal(overrides?.songs ?? []),
    loadCatalog: songsLoadCatalog,
  };

  const articlesService = {
    loading: signal(overrides?.articlesLoading ?? false),
    error: signal<string | null>(overrides?.articlesError ?? null),
    entries: signal(overrides?.articles ?? []),
    loadIndex: articlesLoadIndex,
  };

  const prefsService = {
    preferredLanguages,
  };

  return {
    booksService,
    songsService,
    articlesService,
    prefsService,
    booksLoadCatalog,
    songsLoadCatalog,
    articlesLoadIndex,
  };
}

describe('LibraryHubComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('does not render any language dropdown or chip strip on /library', () => {
    const mocks = createMocks({
      preferredLanguages: ['All'],
      books: [
        { id: 'b1', title: 'Book One', author: 'Author', lang: 'en' },
        { id: 'ta_b2', title: 'Book Two', author: 'Author', lang: 'ta' },
      ],
    });
    TestBed.configureTestingModule({
      imports: [LibraryHubComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: mocks.booksService },
        { provide: SongsService, useValue: mocks.songsService },
        { provide: ArticlesService, useValue: mocks.articlesService },
        { provide: ContentPreferencesService, useValue: mocks.prefsService },
      ],
    });

    const fixture = TestBed.createComponent(LibraryHubComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-language-dropdown')).toBeNull();
    expect(root.querySelector('.lang-strip')).toBeNull();
    expect(root.querySelector('app-library-language-chips')).toBeNull();
  });

  it('renders Continue Reading hero language badge only when book language differs from active filter', () => {
    const progress = {
      bookId: 'ta_grace',
      title: 'Grace Alone',
      author: 'Zac Poonen',
      coverFile: 'grace.jpg',
      chapterIndex: 3,
      totalChapters: 10,
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const mocks = createMocks({
      preferredLanguages: ['All'],
      books: [
        { id: 'ta_grace', title: 'Grace Alone (Tamil)', author: 'Zac Poonen', coverFile: 'grace.jpg', lang: 'ta' },
      ],
      recentBooks: [progress],
      progressMap: { ta_grace: progress },
    });

    TestBed.configureTestingModule({
      imports: [LibraryHubComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: mocks.booksService },
        { provide: SongsService, useValue: mocks.songsService },
        { provide: ArticlesService, useValue: mocks.articlesService },
        { provide: ContentPreferencesService, useValue: mocks.prefsService },
      ],
    });

    const fixture = TestBed.createComponent(LibraryHubComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const hero = root.querySelector('.continue-hero');
    expect(hero).not.toBeNull();
    expect(hero?.textContent).toContain('Continue Reading');
    expect(hero?.textContent).toContain('Grace Alone (Tamil)');
    expect(hero?.textContent).toContain('Chapter 3 of 10');
    // Under 'All', book language matches the active filter -> no badge
    expect(hero?.querySelector('.lang-badge')).toBeNull();

    // Under 'en', Tamil book differs from the active filter -> badge shown
    mocks.prefsService.preferredLanguages.set(['en']);
    fixture.detectChanges();
    expect(hero?.querySelector('.lang-badge')?.textContent?.trim()).toBe('Tamil');

    // Under 'ta', Tamil book matches the active filter -> badge hidden
    mocks.prefsService.preferredLanguages.set(['ta']);
    fixture.detectChanges();
    expect(hero?.querySelector('.lang-badge')).toBeNull();

    const progressBar = hero?.querySelector('[role="progressbar"]');
    expect(progressBar?.getAttribute('aria-valuenow')).toBe('30');

    const resumeLink = hero?.querySelector('a.resume-btn');
    expect(resumeLink?.getAttribute('href')).toBe('/books/ta_grace/chapter/3');
  });

  it('renders KPI dashboard cards with filtered counts, active badge, highlights, and links', () => {
    const progress = {
      bookId: 'b1',
      title: 'Book One',
      author: 'Author',
      chapterIndex: 2,
      totalChapters: 5,
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const mocks = createMocks({
      books: [
        { id: 'b1', title: 'Book One', author: 'Author', lang: 'en' },
        { id: 'ta_b2', title: 'Book Two', author: 'Author', lang: 'ta' },
      ],
      progressMap: { b1: progress },
      articles: [
        { id: 'a1', title: 'Article One', date: '2026-12-01', lang: 'en' },
        { id: 'a2', title: 'Article Two', date: '2026-11-01', lang: 'en' },
      ],
      songs: [
        { id: 's1', title: 'Song One', language: 'en', verses: [], versesRoman: [] },
      ],
    });

    TestBed.configureTestingModule({
      imports: [LibraryHubComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: mocks.booksService },
        { provide: SongsService, useValue: mocks.songsService },
        { provide: ArticlesService, useValue: mocks.articlesService },
        { provide: ContentPreferencesService, useValue: mocks.prefsService },
      ],
    });

    const fixture = TestBed.createComponent(LibraryHubComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const cards = Array.from(root.querySelectorAll('.kpi-grid .kpi-card'));
    expect(cards.length).toBe(3);

    expect(cards[0].getAttribute('href')).toBe('/books');
    expect(cards[0].textContent).toContain('2 Books');
    expect(cards[0].textContent).toContain('1 In Progress');
    expect(cards[0].textContent).toContain('1 Active');
    expect(cards[0].textContent).toContain('Book One');

    expect(cards[1].getAttribute('href')).toBe('/articles');
    expect(cards[1].textContent).toContain('2 Articles');
    expect(cards[1].textContent).toContain('Article One');

    expect(cards[2].getAttribute('href')).toBe('/songs');
    expect(cards[2].textContent).toContain('1 Song');
    expect(cards[2].textContent).toContain('Song One');

    // Syncing preferred languages updates KPI counts
    mocks.prefsService.preferredLanguages.set(['ta']);
    fixture.detectChanges();
    expect(cards[0].textContent).toContain('1 Book');
    expect(cards[1].textContent).toContain('0 Articles');
    expect(cards[2].textContent).toContain('0 Songs');
  });

  it('shows error/retry banner when all three catalogs fail instead of empty-language message', () => {
    const mocks = createMocks({
      booksError: 'Books failed',
      articlesError: 'Articles failed',
      songsError: 'Songs failed',
    });

    TestBed.configureTestingModule({
      imports: [LibraryHubComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: mocks.booksService },
        { provide: SongsService, useValue: mocks.songsService },
        { provide: ArticlesService, useValue: mocks.articlesService },
        { provide: ContentPreferencesService, useValue: mocks.prefsService },
      ],
    });

    const fixture = TestBed.createComponent(LibraryHubComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const errorHost = root.querySelector('ca-error-state');
    const alert = errorHost?.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(root.textContent).not.toContain('No library content found for the selected language.');

    const retryBtn = errorHost?.querySelector('button') as HTMLButtonElement;
    expect(retryBtn?.textContent).toContain('Retry');
    mocks.booksLoadCatalog.mockClear();
    mocks.songsLoadCatalog.mockClear();
    mocks.articlesLoadIndex.mockClear();

    retryBtn.click();
    expect(mocks.booksLoadCatalog).toHaveBeenCalledTimes(1);
    expect(mocks.songsLoadCatalog).toHaveBeenCalledTimes(1);
    expect(mocks.articlesLoadIndex).toHaveBeenCalledTimes(1);
  });
});

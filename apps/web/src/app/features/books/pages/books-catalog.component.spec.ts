import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { BookCatalogItem, BookReadingProgress } from '../models/book.model';
import { BooksService } from '../services/books.service';
import { BooksCatalogComponent } from './books-catalog.component';

const SAMPLE_BOOKS: BookCatalogItem[] = [
  {
    id: 'b1',
    title: 'Foundations of Faith',
    author: 'John Smith',
    subject: 'Discipleship',
    categories: ['Prayer', 'Growth'],
    totalPages: 120,
    lang: 'en',
  },
  {
    id: 'b2',
    title: 'Walking in Grace',
    author: 'Mary Doe',
    subject: 'Devotional',
    categories: ['Grace'],
    totalPages: 80,
    lang: 'en',
  },
  {
    id: 'b3',
    title: 'Life in the Spirit',
    author: 'Paul Lee',
    subject: 'Discipleship',
    categories: ['Holiness'],
    totalPages: 200,
    lang: 'en',
  },
];

const SAMPLE_PROGRESS: Record<string, BookReadingProgress> = {
  b1: {
    bookId: 'b1',
    title: 'Foundations of Faith',
    author: 'John Smith',
    chapterIndex: 3,
    totalChapters: 6,
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
};

describe('BooksService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('bypasses cache when loadCatalog(true) is called and scopes progress key via UserSyncService', async () => {
    const getJson = vi.fn().mockResolvedValue(SAMPLE_BOOKS);
    const userCacheKey = vi.fn((base: string) => `${base}_user42`);
    localStorage.setItem(
      'books_reading_progress_user42',
      JSON.stringify(SAMPLE_PROGRESS),
    );

    TestBed.configureTestingModule({
      providers: [
        BooksService,
        {
          provide: ReleaseDataService,
          useValue: { getJson, urlsFor: () => [] },
        },
        {
          provide: UserSyncService,
          useValue: { userCacheKey },
        },
      ],
    });

    const service = TestBed.inject(BooksService);
    expect(userCacheKey).toHaveBeenCalledWith('books_reading_progress');
    expect(service.progressMap()['b1']?.chapterIndex).toBe(3);

    service.saveProgress({
      ...SAMPLE_PROGRESS['b1'],
      chapterIndex: 4,
    });
    expect(
      JSON.parse(localStorage.getItem('books_reading_progress_user42') ?? '{}')['b1']
        .chapterIndex,
    ).toBe(4);

    await service.loadCatalog();
    expect(getJson).toHaveBeenCalledWith('books/catalog.json', true);

    await service.loadCatalog();
    expect(getJson).toHaveBeenCalledTimes(1);

    await service.loadCatalog(true);
    expect(getJson).toHaveBeenCalledTimes(2);
    expect(getJson).toHaveBeenLastCalledWith('books/catalog.json', false);
  });
});

describe('BooksCatalogComponent', () => {
  let fixture: ComponentFixture<BooksCatalogComponent>;
  let catalog: ReturnType<typeof signal<BookCatalogItem[]>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let error: ReturnType<typeof signal<string | null>>;
  let progressMap: ReturnType<typeof signal<Record<string, BookReadingProgress>>>;
  let loadCatalog: ReturnType<typeof vi.fn>;
  let preferredLanguages: ReturnType<typeof signal<string[]>>;

  beforeEach(async () => {
    localStorage.clear();
    catalog = signal<BookCatalogItem[]>(SAMPLE_BOOKS);
    loading = signal<boolean>(false);
    error = signal<string | null>(null);
    progressMap = signal<Record<string, BookReadingProgress>>(SAMPLE_PROGRESS);
    loadCatalog = vi.fn().mockResolvedValue(undefined);
    preferredLanguages = signal<string[]>(['All']);

    const booksServiceStub = {
      catalog,
      loading,
      error,
      progressMap,
      loadCatalog,
      coverUrls: () => [],
      coverUrl: () => '',
      recentBooks: () =>
        Object.values(progressMap()).sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        ),
    };

    await TestBed.configureTestingModule({
      imports: [BooksCatalogComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: booksServiceStub },
        {
          provide: ScreenClassService,
          useValue: { isCompact: signal(true), screenClass: signal('compact') },
        },
        {
          provide: ContentPreferencesService,
          useValue: { preferredLanguages },
        },
        {
          provide: HeaderSearchService,
          useValue: { register: () => () => {} },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BooksCatalogComponent);
    fixture.detectChanges();
  });

  it('renders book count subtitle, subject pills, footer progress/pages, and Continue Reading author + fallback cover + progress bar', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.page-subtitle')?.textContent?.trim()).toBe('3 Books');

    const recentBar = el.querySelector('.recent-progress-track');
    expect(recentBar?.getAttribute('aria-valuenow')).toBe('50');
    const recentMuted = el.querySelector('.recent-info .muted')?.textContent ?? '';
    expect(recentMuted).toContain('John Smith');
    expect(recentMuted).toContain('Ch. 3 / 6');
    expect(recentMuted).toContain('50%');

    const fallback = el.querySelector('.recent-cover-fallback');
    expect(fallback).toBeTruthy();
    expect(fallback?.textContent?.trim()).toBe('menu_book');

    const cards = Array.from(el.querySelectorAll('app-book-card'));
    expect(cards.length).toBe(3);
    expect(cards[0].textContent).toContain('Discipleship');
    expect(cards[0].textContent).toContain('50%');
    expect(cards[1].textContent).toContain('Devotional');
    expect(cards[1].textContent).toContain('80p');
  });

  it('shows singular/plural Book count with author when catalog shares a single author', () => {
    catalog.set([
      { id: 'z1', title: 'New Wine', author: 'Zac Poonen', lang: 'en' },
    ]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page-subtitle')
        ?.textContent?.trim(),
    ).toBe('1 Book \u2022 Zac Poonen');

    catalog.set([
      { id: 'z1', title: 'New Wine', author: 'Zac Poonen', lang: 'en' },
      { id: 'z2', title: 'Practical Discipleship', author: 'Zac Poonen', lang: 'en' },
    ]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page-subtitle')
        ?.textContent?.trim(),
    ).toBe('2 Books \u2022 Zac Poonen');
  });

  it('switches Continue Reading image to menu_book fallback when cover fails to load', () => {
    progressMap.set({
      b1: {
        ...SAMPLE_PROGRESS['b1'],
        coverFile: 'broken-cover.jpg',
      },
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const img = el.querySelector<HTMLImageElement>('.recent-cover');
    expect(img).toBeTruthy();
    img?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img.recent-cover')).toBeNull();
    expect(el.querySelector('.recent-cover-fallback')?.textContent?.trim()).toBe('menu_book');
  });

  it('searches across subject and categories alongside title and author', () => {
    fixture.componentInstance.search.set('prayer');
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredBooks().map((b) => b.id)).toEqual(['b1']);
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page-subtitle')
        ?.textContent?.trim(),
    ).toBe('1 of 3 Books \u2022 John Smith');

    fixture.componentInstance.search.set('devotional');
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredBooks().map((b) => b.id)).toEqual(['b2']);
  });

  it('refreshes catalog bypassing cache when Refresh button is clicked', () => {
    loadCatalog.mockClear();
    const refreshBtn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '.refresh-btn button',
    );
    expect(refreshBtn).toBeTruthy();
    refreshBtn?.click();
    expect(loadCatalog).toHaveBeenCalledWith(true);
  });

  it('toggles and persists viewBySubjects shelves in localStorage', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.subject-shelf').length).toBe(0);

    fixture.componentInstance.toggleViewBySubjects();
    fixture.detectChanges();
    expect(localStorage.getItem('books_catalog_view_by_subjects')).toBe('true');

    const shelves = Array.from(el.querySelectorAll('.subject-shelf'));
    expect(shelves.length).toBe(2);
    expect(shelves[0].querySelector('.section-title')?.textContent?.trim()).toBe(
      'Devotional',
    );
    expect(shelves[1].querySelector('.section-title')?.textContent?.trim()).toBe(
      'Discipleship',
    );
  });

  it('renders skeleton, error state with retry, and empty state with Clear filters', () => {
    const el = fixture.nativeElement as HTMLElement;

    loading.set(true);
    fixture.detectChanges();
    expect(el.querySelectorAll('ca-skeleton').length).toBeGreaterThan(0);

    loading.set(false);
    error.set('Network down');
    fixture.detectChanges();
    expect(el.querySelector('ca-error-state')).toBeTruthy();
    loadCatalog.mockClear();
    el.querySelector<HTMLButtonElement>('ca-error-state button')?.click();
    expect(loadCatalog).toHaveBeenCalledWith(true);

    error.set(null);
    fixture.componentInstance.search.set('nonexistent-book');
    fixture.detectChanges();
    expect(el.querySelector('ca-empty-state')).toBeTruthy();
    el.querySelector<HTMLButtonElement>('ca-empty-state button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.search()).toBe('');
    expect(el.querySelectorAll('app-book-card').length).toBe(3);
  });

  it('uses LibraryLanguageChips without dropdown and clears local selection on Clear filters', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-language-dropdown')).toBeNull();
    expect(el.querySelector('.header-filters .lang-strip')).toBeNull();
    expect(el.querySelector('app-library-language-chips')).not.toBeNull();

    catalog.set([
      ...SAMPLE_BOOKS,
      { id: 'ta1', title: 'Tamil Book', author: 'Zac', lang: 'ta' },
    ]);
    fixture.detectChanges();

    const chips = Array.from(el.querySelectorAll<HTMLButtonElement>('app-library-language-chips ca-chip.lang-chip button.chip-main'));
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['English', 'தமிழ்']);

    chips[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredBooks().map((b) => b.id)).toEqual(['ta1']);

    fixture.componentInstance.clearFilters();
    fixture.detectChanges();
    expect(fixture.componentInstance.pageLanguages.hasLocalSelection()).toBe(false);
    expect(fixture.componentInstance.filteredBooks().length).toBe(4);
  });
});

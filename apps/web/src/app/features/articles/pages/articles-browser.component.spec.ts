import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { ArticleIndexEntry } from '../models/article.model';
import {
  ArticleCollectionsService,
  ArticleState,
} from '../services/article-collections.service';
import { ArticlesService } from '../services/articles.service';
import { ArticlesBrowserComponent } from './articles-browser.component';

const SAMPLE_ARTICLES: ArticleIndexEntry[] = [
  {
    id: '2026_05_10',
    title: 'Grace in Trials',
    date: '2026-05-10',
    year: 2026,
    lang: 'en',
  },
  {
    id: '2026_03_01',
    title: 'Walking in Humility',
    date: '2026-03-01',
    year: 2026,
    lang: 'ta',
  },
  {
    id: '2025_11_20',
    title: 'Faith That Endures',
    date: '2025-11-20',
    year: 2025,
    lang: 'en',
  },
  {
    id: '2024_08_04',
    title: 'Renewed by the Spirit',
    date: '2024-08-04',
    year: 2024,
    lang: 'en',
  },
];

describe('ArticlesService.loadIndex', () => {
  let service: ArticlesService;
  let getJson: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getJson = vi.fn().mockResolvedValue(SAMPLE_ARTICLES);
    TestBed.configureTestingModule({
      providers: [
        ArticlesService,
        {
          provide: ReleaseDataService,
          useValue: {
            getJson,
            publicUrlFor: (path: string) => `https://example.com/${path}`,
          },
        },
      ],
    });
    service = TestBed.inject(ArticlesService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('uses cached entries on repeated loadIndex() calls without forceRefresh', async () => {
    await service.loadIndex();
    await service.loadIndex();

    expect(getJson).toHaveBeenCalledTimes(1);
    expect(getJson).toHaveBeenCalledWith('articles/articles_index.json', true);
    expect(service.entries().length).toBe(4);
  });

  it('bypasses early return and cache when forceRefresh is true', async () => {
    await service.loadIndex();
    const updated: ArticleIndexEntry[] = [
      ...SAMPLE_ARTICLES,
      {
        id: '2026_06_01',
        title: 'Fresh Word',
        date: '2026-06-01',
        year: 2026,
        lang: 'en',
      },
    ];
    getJson.mockResolvedValueOnce(updated);

    await service.loadIndex(true);

    expect(getJson).toHaveBeenCalledTimes(2);
    expect(getJson).toHaveBeenLastCalledWith(
      'articles/articles_index.json',
      false,
    );
    expect(service.entries().length).toBe(5);
    expect(service.entries()[0].id).toBe('2026_06_01');
  });

  it('keeps existing entries intact if a forceRefresh fails', async () => {
    await service.loadIndex();
    expect(service.entries().length).toBe(4);

    getJson.mockRejectedValueOnce(new Error('Network offline'));
    await service.loadIndex(true);

    expect(service.entries().length).toBe(4);
    expect(service.error()).toBe('Network offline');
    expect(service.loading()).toBe(false);
  });
});

describe('ArticlesBrowserComponent', () => {
  let fixture: ComponentFixture<ArticlesBrowserComponent>;
  let component: ArticlesBrowserComponent;
  let getJson: ReturnType<typeof vi.fn>;
  let preferredLanguages: ReturnType<typeof signal<string[]>>;
  let statesMap: Map<string, ArticleState>;
  let articlesService: ArticlesService;

  beforeEach(async () => {
    getJson = vi.fn().mockResolvedValue(SAMPLE_ARTICLES);
    preferredLanguages = signal<string[]>(['All']);
    statesMap = new Map<string, ArticleState>([
      ['en:2026_05_10', { favourite: true, later: false, completed: false }],
      ['ta:2026_03_01', { favourite: false, later: true, completed: false }],
      [
        'en:2025_11_20',
        {
          favourite: false,
          later: false,
          completed: false,
          progress: { session: 's1', started: 1700000000000, percent: 45 },
        },
      ],
      ['en:2024_08_04', { favourite: false, later: false, completed: true }],
    ]);

    const collectionsMock = {
      guestAvailable: signal(false),
      key: (lang: string, id: string) =>
        `${lang.trim().toLowerCase() || 'en'}:${id}`,
      get: (key: string): ArticleState => statesMap.get(key) ?? {},
      favourite: vi.fn(),
      later: vi.fn(),
      start: vi.fn(),
      completed: vi.fn(),
      mergeGuestCollections: vi.fn(),
      dismissGuestMerge: vi.fn(),
    };

    const screenMock = {
      isCompact: signal(false),
      width: signal(1280),
      height: signal(800),
      screenClass: signal<'expanded'>('expanded'),
    };

    await TestBed.configureTestingModule({
      imports: [ArticlesBrowserComponent],
      providers: [
        provideRouter([]),
        ArticlesService,
        {
          provide: ReleaseDataService,
          useValue: {
            getJson,
            publicUrlFor: (path: string) => `https://example.com/${path}`,
          },
        },
        { provide: ArticleCollectionsService, useValue: collectionsMock },
        { provide: ScreenClassService, useValue: screenMock },
        {
          provide: ContentPreferencesService,
          useValue: { preferredLanguages },
        },
        {
          provide: HeaderSearchService,
          useValue: { register: vi.fn(() => () => undefined) },
        },
        {
          provide: AiSearchLauncherService,
          useValue: { launchArticles: vi.fn() },
        },
      ],
    }).compileComponents();

    articlesService = TestBed.inject(ArticlesService);
    fixture = TestBed.createComponent(ArticlesBrowserComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('groups articles under descending year headings with per-year count badges', () => {
    const groups = component.yearGroups();
    expect(groups.map((g) => ({ year: g.year, count: g.count }))).toEqual([
      { year: '2026', count: 2 },
      { year: '2025', count: 1 },
      { year: '2024', count: 1 },
    ]);

    const el: HTMLElement = fixture.nativeElement;
    const headings = Array.from(el.querySelectorAll('.year-heading h2')).map(
      (n) => n.textContent?.trim(),
    );
    const counts = Array.from(el.querySelectorAll('.year-count')).map((n) =>
      n.textContent?.trim(),
    );
    expect(headings).toEqual(['2026', '2025', '2024']);
    expect(counts).toEqual(['2', '1', '1']);
    expect(el.querySelector('.page-subtitle')?.textContent?.trim()).toBe(
      '4 articles \u2022 All',
    );
  });

  it('filters by year using the year strip and keeps grouping accurate', () => {
    component.selectedYear.set('2026');
    fixture.detectChanges();

    expect(component.yearGroups().map((g) => g.year)).toEqual(['2026']);
    expect(component.yearGroups()[0].count).toBe(2);
    expect(fixture.nativeElement.querySelector('.page-subtitle')?.textContent?.trim()).toBe(
      '2 articles \u2022 All',
    );
  });

  it('preserves full year count badge when visibleLimit paginates items', () => {
    component.visibleLimit.set(1);
    fixture.detectChanges();

    expect(component.visibleYearGroups()).toEqual([
      {
        year: '2026',
        count: 2,
        items: [SAMPLE_ARTICLES[0]],
      },
    ]);
  });

  it('filters by language and updates the count/language subtitle', () => {
    component.pageLanguages.toggle('en');
    fixture.detectChanges();

    expect(component.filteredArticles().length).toBe(3);
    expect(
      fixture.nativeElement.querySelector('.page-subtitle')?.textContent?.trim(),
    ).toBe('3 articles \u2022 English');

    component.pageLanguages.toggle('ta');
    fixture.detectChanges();
    expect(component.filteredArticles().length).toBe(4);
    expect(
      fixture.nativeElement.querySelector('.page-subtitle')?.textContent?.trim(),
    ).toBe('4 articles \u2022 2 languages');
  });

  it('filters by collection status and favourites', () => {
    component.favourites.set(true);
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2026_05_10']);

    component.favourites.set(false);
    component.filter.set('Read later');
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2026_03_01']);

    component.filter.set('In progress');
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2025_11_20']);

    component.filter.set('Completed');
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2024_08_04']);
  });

  it('filters by search title or date', () => {
    component.search.set('humility');
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2026_03_01']);

    component.search.set('2025-11');
    expect(component.filteredArticles().map((a) => a.id)).toEqual(['2025_11_20']);
  });

  it('triggers forceRefresh from the refresh button and preserves articles on error', async () => {
    const spy = vi.spyOn(articlesService, 'loadIndex');
    getJson.mockRejectedValueOnce(new Error('Refresh failed'));

    const refreshBtn = fixture.nativeElement.querySelector(
      '.refresh-btn button',
    ) as HTMLButtonElement;
    refreshBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(spy).toHaveBeenCalledWith(true);
    expect(articlesService.entries().length).toBe(4);
    expect(fixture.nativeElement.querySelector('.refresh-error')?.textContent).toContain(
      'Refresh failed',
    );
    expect(fixture.nativeElement.querySelectorAll('.article-card').length).toBe(4);
  });

  it('shows Clear search when only search is active and resets search on click', () => {
    component.search.set('nonexistent-xyz');
    fixture.detectChanges();

    expect(component.emptyActionLabel()).toBe('Clear search');
    const actionBtn = fixture.nativeElement.querySelector(
      'ca-empty-state button',
    ) as HTMLButtonElement;
    actionBtn.click();
    fixture.detectChanges();

    expect(component.search()).toBe('');
    expect(component.filteredArticles().length).toBe(4);
  });

  it('shows Clear filters when non-search filters are active and resets all filters on click', () => {
    component.selectedYear.set('2024');
    component.favourites.set(true);
    fixture.detectChanges();

    expect(component.filteredArticles().length).toBe(0);
    expect(component.emptyActionLabel()).toBe('Clear filters');

    const actionBtn = fixture.nativeElement.querySelector(
      'ca-empty-state button',
    ) as HTMLButtonElement;
    actionBtn.click();
    fixture.detectChanges();

    expect(component.selectedYear()).toBe('All');
    expect(component.favourites()).toBe(false);
    expect(component.filter()).toBe('');
    expect(component.search()).toBe('');
    expect(component.pageLanguages.hasLocalSelection()).toBe(false);
    expect(component.filteredArticles().length).toBe(4);
  });

  it('exposes ARIA group labels, aria-pressed on year chips, favourite tint, and aria-hidden icons on progress', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('app-language-dropdown')).toBeNull();
    expect(el.querySelector('.header-filters .lang-strip')).toBeNull();
    expect(el.querySelector('app-library-language-chips .lang-chips-row')?.getAttribute('role')).toBe('group');
    expect(el.querySelector('app-library-language-chips .fav-chip')?.textContent).toContain('Favourites');
    expect(el.querySelector('.status-filters')?.getAttribute('role')).toBe('group');
    expect(el.querySelector('.year-strip')?.getAttribute('role')).toBe('group');

    const yearButtons = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.year-strip ca-chip button.chip-main'),
    );
    expect(yearButtons[0].getAttribute('aria-pressed')).toBe('true');
    component.selectedYear.set('2025');
    fixture.detectChanges();
    const pressedYear = yearButtons.find((b) => b.textContent?.trim() === '2025');
    expect(pressedYear?.getAttribute('aria-pressed')).toBe('true');

    component.selectedYear.set('All');
    fixture.detectChanges();
    const favChip = el.querySelector<HTMLElement>('app-article-controls .favourite');
    expect(favChip?.classList.contains('is-favourite')).toBe(true);

    const progressIcons = Array.from(
      el.querySelectorAll('app-article-progress .material-symbols-rounded'),
    );
    expect(progressIcons.length).toBeGreaterThan(0);
    expect(progressIcons.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('navigates when clicking the article card surface while ignoring inner control clicks', () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const el: HTMLElement = fixture.nativeElement;

    const firstCard = el.querySelector<HTMLElement>('.article-card');
    const dateBadge = firstCard?.querySelector<HTMLElement>('.date-badge');
    expect(firstCard).toBeTruthy();
    expect(dateBadge).toBeTruthy();

    const favBtn = firstCard?.querySelector<HTMLButtonElement>(
      'app-article-controls .favourite button',
    );
    favBtn?.click();
    expect(navSpy).not.toHaveBeenCalled();

    dateBadge?.click();
    expect(navSpy).toHaveBeenCalledWith(['/article', '2026_05_10'], {
      queryParams: { lang: 'en' },
    });
  });
});

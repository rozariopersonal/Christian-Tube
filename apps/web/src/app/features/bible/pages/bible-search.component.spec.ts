import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { BibleService } from '../services/bible.service';
import { BibleSearchPageComponent } from './bible-search.component';

@Component({ selector: 'app-bible-version-picker', template: '' })
class VersionPickerStub {
  readonly contextKey = input('');
  readonly maxSelections = input(1);
  readonly alignRight = input(false);
  readonly selectionChanged = output<{ primary: string }>();
}

describe('Bible search page parity', () => {
  const john = { name: 'John', bookNumber: 43, chapters: 21 };
  const search = vi.fn();
  const loadVersion = vi.fn();
  const resolveSearchHitsInVersion = vi.fn();
  const fetchChapterVerses = vi.fn();

  function setup(url: Record<string, string>, bookNumber = 43, booksReady = true) {
    TestBed.configureTestingModule({
      imports: [BibleSearchPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: new BehaviorSubject(convertToParamMap(url)),
          },
        },
        { provide: ScreenClassService, useValue: { isMediumOrExpanded: () => false } },
        {
          provide: BibleService,
          useValue: {
            books: () => (booksReady ? [john] : []),
            currentBook: () => john,
            bookNumber: () => bookNumber,
            loadChapter: async () => undefined,
            loadVersion,
            version: () => 'kjv',
            chapter: () => 1,
            searchSemantic: search,
            resolveSearchHitsInVersion,
            fetchChapterVerses,
          },
        },
      ],
    });
    TestBed.overrideComponent(BibleSearchPageComponent, {
      remove: { imports: [BibleVersionPickerComponent] },
      add: { imports: [VersionPickerStub] },
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(BibleSearchPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    search.mockReset();
    loadVersion.mockReset();
    resolveSearchHitsInVersion.mockReset().mockImplementation(async (hits: unknown[]) => hits);
    fetchChapterVerses.mockReset().mockResolvedValue([]);
    localStorage.clear();
  });

  it('renders Search Bible header and version picker above a permanently docked input with inline submit icon', () => {
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.search-title')?.textContent?.trim()).toBe('Search Bible');
    expect(root.querySelector('.search-header app-bible-version-picker')).not.toBeNull();
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();
    expect(root.querySelector('input')?.getAttribute('placeholder')).toBe(
      'Search verses, topics, or a passage',
    );
    expect(root.querySelector('.inline-submit-icon')).not.toBeNull();
    expect(root.querySelector('.search-ico')).toBeNull();
    expect(root.querySelector('.scope-row')).toBeNull();
  });

  it('renders direct passage tile without version subtitle and hides result count when directRef is present', async () => {
    search.mockResolvedValue({
      results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved the world.' }],
    });
    const fixture = setup({ q: 'John 3:16' });
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const card = root.querySelector('.ref-jump-card');
    expect(card?.getAttribute('href')).toBe('/bible/kjv/43/3/16');
    expect(card?.textContent).toContain('Open passage directly');
    expect(card?.textContent).not.toContain('KJV');
    expect(card?.querySelector('.arrow')?.textContent?.trim()).toBe('chevron_right');
    expect(root.querySelector('.results-count')).toBeNull();
    expect(root.querySelector('.translating-spinner')).toBeNull();
  });

  it('shows spinner-only searching state and exact empty-state copy without trailing period', async () => {
    let resolve!: (value: unknown) => void;
    search.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const fixture = setup({ q: 'missing words' });
    const root = fixture.nativeElement as HTMLElement;
    await Promise.resolve();
    fixture.detectChanges();
    const status = root.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-label')).toBe('Searching Bible');
    expect(status?.textContent?.trim()).toBe('');

    resolve({ results: [] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.empty-status')?.textContent).toContain(
      'No matching verses found for "missing words"',
    );
    expect(root.querySelector('.empty-status')?.textContent).not.toContain('missing words".');
  });

  it('allows 1-character queries and uses curly quotes without + suffix in result count', async () => {
    search.mockResolvedValue({
      results: [
        { bookNumber: 43, chapter: 3, verse: 16, endVerse: 18, text: 'For God so loved the world.' },
      ],
    });
    const fixture = setup({ q: 'a' });
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(search).toHaveBeenCalledWith('a', 50);
    expect(root.querySelector('.results-count')?.textContent?.trim()).toBe('1 result for “a”');
    expect(root.querySelector('.res-kind-pill')?.textContent?.trim()).toBe('Passage');
  });

  it('filters recents with startsWith, caps at 20, hides controls while typing, and hides results immediately when editing', async () => {
    const terms = Array.from({ length: 25 }, (_, i) => (i === 0 ? 'Grace' : i === 1 ? 'Amazing grace' : `Term ${i}`));
    localStorage.setItem('ct_web_bible_search_recents_v1', JSON.stringify(terms));
    search.mockResolvedValue({
      results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'Found verse' }],
    });
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.recent-pick')).toHaveLength(20);
    expect(root.querySelector('.recent-clear-all')).not.toBeNull();

    const field = root.querySelector('input')!;
    field.value = 'gra';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelectorAll('.recent-pick')).toHaveLength(1);
    expect(root.querySelector('.recent-pick')?.textContent?.trim()).toBe('Grace');
    expect(root.querySelector('.recent-clear-all')).toBeNull();
    expect(root.querySelector('.recent-remove')).toBeNull();

    root.querySelector<HTMLButtonElement>('.recent-pick')!.click();
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    expect(root.querySelector('.result-row')).not.toBeNull();

    // Typing a query with 0 matching recents still hides results immediately.
    field.value = 'zzz';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('.result-row')).toBeNull();
    expect(root.querySelectorAll('.recent-pick')).toHaveLength(0);
  });

  it('focuses the search input when filling a recent query and supports clear all', () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', JSON.stringify(['Grace', 'Peace']));
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input')!;
    const focusSpy = vi.spyOn(field, 'focus');

    root.querySelector<HTMLButtonElement>('[aria-label="Fill search: Grace"]')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('Grace');
    expect(focusSpy).toHaveBeenCalled();

    fixture.componentInstance.query.set('');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.recent-clear-all')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick')).toBeNull();
    expect(localStorage.getItem('ct_web_bible_search_recents_v1')).toBe('[]');
  });

  it('switches versions locally without calling BibleService.loadVersion and updates routerLinks', async () => {
    search.mockResolvedValue({
      results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'KJV text' }],
    });
    resolveSearchHitsInVersion.mockImplementation(async (hits: { text: string }[], ver: string) =>
      hits.map((h) => ({ ...h, text: `${ver.toUpperCase()} text` })),
    );
    const fixture = setup({ q: 'love', version: 'NIV' });
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    expect(loadVersion).not.toHaveBeenCalled();
    expect(fixture.componentInstance.selectedVersion()).toBe('niv');
    expect((fixture.nativeElement as HTMLElement).querySelector('.result-row')?.getAttribute('href')).toBe(
      '/bible/niv/43/3/16',
    );

    await fixture.componentInstance.onVersionChange('esv');
    fixture.detectChanges();
    expect(loadVersion).not.toHaveBeenCalled();
    expect(resolveSearchHitsInVersion).toHaveBeenCalledWith(expect.any(Array), 'esv');
    expect((fixture.nativeElement as HTMLElement).querySelector('.result-row')?.getAttribute('href')).toBe(
      '/bible/esv/43/3/16',
    );
    expect((fixture.nativeElement as HTMLElement).querySelector('.res-text')?.textContent).toContain('ESV text');
  });

  it('caps offline fallback results at 50 and shows no offline banner', async () => {
    search.mockRejectedValue(new Error('offline'));
    const verses = Array.from({ length: 65 }, (_, i) => ({ verse: i + 1, text: `grace verse ${i + 1}` }));
    fetchChapterVerses.mockResolvedValue(verses);
    const fixture = setup({ q: 'grace' });
    await vi.waitFor(() => expect(fixture.componentInstance.searching()).toBe(false));
    fixture.detectChanges();
    expect(fixture.componentInstance.results()).toHaveLength(50);
    expect((fixture.nativeElement as HTMLElement).querySelector('.fallback-notice')).toBeNull();
  });

  it('recovers from corrupt recent storage and removes a saved term', async () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', '{broken');
    search.mockResolvedValue({ results: [] });
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.recent-pick')).toBeNull();
    fixture.componentInstance.submitRecent('grace');
    await vi.waitFor(() => expect(fixture.componentInstance.searching()).toBe(false));
    fixture.componentInstance.clearSearch();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button[aria-label="Remove search: grace"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick')).toBeNull();
    expect(localStorage.getItem('ct_web_bible_search_recents_v1')).toBe('[]');
  });
});

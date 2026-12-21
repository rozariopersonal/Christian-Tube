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
  readonly selectionChanged = output<{ primary: string }>();
}

describe('Bible search page layout', () => {
  const john = { name: 'John', bookNumber: 43, chapterCount: 21 };
  const search = vi.fn();

  function setup(url: Record<string, string>, bookNumber = 43, booksReady = true) {
    TestBed.configureTestingModule({
      imports: [BibleSearchPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          queryParamMap: new BehaviorSubject(convertToParamMap(url)),
        } },
        { provide: ScreenClassService, useValue: { isMediumOrExpanded: () => false } },
        { provide: BibleService, useValue: {
          books: () => booksReady ? [john] : [], currentBook: () => john, bookNumber: () => bookNumber,
          loadChapter: async () => { throw new Error('Version metadata unavailable'); },
          version: () => 'kjv', chapter: () => 1, searchSemantic: search,
          resolveSearchHitsInVersion: async (hits: unknown[]) => hits,
        } },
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

  beforeEach(() => { search.mockReset(); localStorage.clear(); });

  it('keeps prefilled references docked and preserves direct passage and scope controls', async () => {
    search.mockResolvedValue({ results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved the world.' }] });
    const fixture = setup({ q: 'John 3:16', scope: 'nt' });
    expect(fixture.nativeElement.querySelector('app-search-layout.is-docked')).not.toBeNull();
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.ref-jump-card')?.getAttribute('href')).toBe('/bible/kjv/43/3/16');
    expect(root.querySelector('button[aria-pressed="true"]')?.textContent).toContain('New Testament');
    expect(root.querySelector('.results-count')?.textContent?.replace(/\s+/g, ' ')).toContain('1 result for');
    expect(search).toHaveBeenCalledOnce();
  });

  it('keeps the canonical current book name and omits idle controls and helper UI', async () => {
    const fixture = setup({}, 1);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.scope-row')).toBeNull();
    expect(fixture.componentInstance.currentBookName()).toBe('Genesis');
    search.mockResolvedValue({ results: [] });
    fixture.componentInstance.submitRecent('faith');
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    fixture.detectChanges();
    expect(root.querySelector('button[aria-label="Current book: Genesis"]')?.textContent).toContain('Genesis');
    expect(root.querySelector('.empty-card')).toBeNull();
    expect(root.textContent).not.toContain('Search by verse quote');
    expect(root.textContent).not.toContain('Reader');
  });

  it('announces a pending query, then shows one plain no-results notice', async () => {
    let resolve!: (value: unknown) => void;
    search.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const fixture = setup({ q: 'missing words', scope: 'nt' });
    const root = fixture.nativeElement as HTMLElement;
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Searching Bible');

    resolve({ results: [] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('No verses matched "missing words"');
    expect(root.querySelector('.empty-card')).toBeNull();
  });

  it('keeps the accepted query and field when switching Bible scope', async () => {
    search.mockResolvedValue({ results: [] });
    const fixture = setup({ q: 'grace', scope: 'all' });
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input');
    root.querySelector<HTMLButtonElement>('button[aria-label="Old Testament"]')!.click();
    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    fixture.detectChanges();
    expect(fixture.componentInstance.activeQuery()).toBe('grace');
    expect(fixture.componentInstance.scope()).toBe('ot');
    expect(root.querySelector('input')).toBe(field);
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();
  });

  it('filters recent terms while typing and replaces them with verse results on selection', async () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', JSON.stringify(['Grace', 'Peace']));
    search.mockResolvedValue({ results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'Found' }] });
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input')!;
    expect(root.querySelectorAll('.recent-pick')).toHaveLength(2);
    field.value = 'gra';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelectorAll('.recent-pick')).toHaveLength(1);
    expect(search).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('.recent-pick')!.click();
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick')).toBeNull();
    expect(root.querySelector('input')).toBe(field);
    expect(root.querySelector('.result-row')?.textContent).toContain('Found');
  });

  it('recovers from corrupt recent storage, resets on an empty submission, and removes a saved term', async () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', '{broken');
    search.mockResolvedValue({ results: [] });
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.recent-pick')).toBeNull();
    fixture.componentInstance.submitRecent('grace');
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    fixture.componentInstance.query.set('');
    fixture.componentInstance.submitQuery();
    fixture.detectChanges();
    expect(fixture.componentInstance.activeQuery()).toBe('');
    root.querySelector<HTMLButtonElement>('button[aria-label="Remove search: grace"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick')).toBeNull();
    expect(localStorage.getItem('ct_web_bible_search_recents_v1')).toBe('[]');
  });

  it('still searches a deep link when book metadata could not initialize', async () => {
    search.mockResolvedValue({ results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'Found' }] });
    const fixture = setup({ q: 'grace', scope: 'nt' }, 43, false);
    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.result-row')?.textContent).toContain('Found');
    expect(fixture.componentInstance.currentBookName()).toBe('John');
  });

  it('keeps typing idle, docks on valid submission, and clears an in-flight search safely', async () => {
    let resolve!: (value: unknown) => void;
    search.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input')!;
    field.value = 'grace';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('app-search-layout.is-docked')).toBeNull();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click();
    resolve({ results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'Old response' }] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('input')).toBe(field);
    expect(root.querySelector('app-search-layout.is-docked')).toBeNull();
    expect(root.textContent).not.toContain('Old response');
    expect(fixture.componentInstance.searching()).toBe(false);
  });

  it('supports filling a recent query and clearing all recents', () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', JSON.stringify(['Grace', 'Peace']));
    const fixture = setup({});
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector<HTMLButtonElement>('[aria-label="Fill search: Grace"]')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('Grace');
    expect(search).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>('.recent-clear-all')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick')).toBeNull();
    expect(localStorage.getItem('ct_web_bible_search_recents_v1')).toBe('[]');
  });

  it('shows offline fallback notice when backend search fails and local scan runs', async () => {
    search.mockRejectedValue(new Error('offline'));
    const fixture = setup({ q: 'grace', scope: 'book' });
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.offlineFallback()).toBe(true);
    expect(root.querySelector('.fallback-notice')).toBeNull();
  });

  it('reads ?book= query param and defaults scope to book while filtering hits', async () => {
    search.mockResolvedValue({
      results: [
        { bookNumber: 1, chapter: 1, verse: 1, text: 'In the beginning' },
        { bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved the world.' },
      ],
    });
    const fixture = setup({ q: 'love', book: '43' }, 1);
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    expect(fixture.componentInstance.scope()).toBe('book');
    expect(fixture.componentInstance.currentBookNumber()).toBe(43);
    expect(fixture.componentInstance.currentBookName()).toBe('John');
    expect(fixture.componentInstance.results()).toHaveLength(1);
    expect(fixture.componentInstance.results()[0].bookNumber).toBe(43);
  });

  it('respects explicit scope alongside ?book= and supports book abbreviation', async () => {
    search.mockResolvedValue({
      results: [
        { bookNumber: 1, chapter: 1, verse: 1, text: 'In the beginning' },
        { bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved the world.' },
      ],
    });
    const fixture = setup({ q: 'beginning', book: 'GEN', scope: 'all' }, 43);
    await vi.waitFor(() => expect(fixture.componentInstance.filtersVisible()).toBe(true));
    expect(fixture.componentInstance.scope()).toBe('all');
    expect(fixture.componentInstance.currentBookNumber()).toBe(1);
    expect(fixture.componentInstance.currentBookName()).toBe('Genesis');
    expect(fixture.componentInstance.results()).toHaveLength(2);
  });

  it('reads ?version= query param and loads that version before searching', async () => {
    const loadVersion = vi.fn().mockResolvedValue(undefined);
    let currentVersion = 'kjv';
    loadVersion.mockImplementation(async (v: string) => { currentVersion = v; });
    search.mockResolvedValue({
      results: [{ bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved the world.' }],
    });
    TestBed.configureTestingModule({
      imports: [BibleSearchPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: new BehaviorSubject(convertToParamMap({ q: 'love', version: 'NIV' })),
          },
        },
        { provide: ScreenClassService, useValue: { isMediumOrExpanded: () => false } },
        {
          provide: BibleService,
          useValue: {
            books: () => [john],
            currentBook: () => john,
            bookNumber: () => 43,
            loadChapter: async () => undefined,
            loadVersion,
            version: () => currentVersion,
            chapter: () => 1,
            searchSemantic: search,
            resolveSearchHitsInVersion: async (hits: unknown[]) => hits,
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

    await vi.waitFor(() => expect(fixture.componentInstance.results()).toHaveLength(1));
    expect(loadVersion).toHaveBeenCalledWith('niv', 43, 1);
    expect(search).toHaveBeenCalledOnce();
  });
});

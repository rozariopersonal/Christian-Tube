import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { BibleService } from '../services/bible.service';
import { BibleSearchSheetComponent } from './bible-search-sheet.component';

@Component({ selector: 'app-bible-version-picker', template: '' })
class VersionPickerStub {
  readonly contextKey = input('');
  readonly maxSelections = input(1);
  readonly alignRight = input(false);
  readonly selectionChanged = output<{ primary: string }>();
}

describe('BibleSearchSheetComponent', () => {
  const searchSemantic = vi.fn();
  const resolveSearchHitsInVersion = vi.fn(async (hits: unknown[]) => hits);
  const loadVersion = vi.fn(async () => undefined);
  const getJson = vi.fn();
  const launchBibleSearch = vi.fn();

  function setup() {
    TestBed.configureTestingModule({
      imports: [BibleSearchSheetComponent],
      providers: [
        provideRouter([]),
        {
          provide: ReleaseDataService,
          useValue: { getJson },
        },
        {
          provide: AiSearchLauncherService,
          useValue: { launchBibleSearch },
        },
        {
          provide: BibleService,
          useValue: {
            searchSemantic,
            resolveSearchHitsInVersion,
            loadVersion,
            version: () => 'kjv',
            bookNumber: () => 43,
            chapter: () => 3,
          },
        },
      ],
    });
    TestBed.overrideComponent(BibleSearchSheetComponent, {
      remove: { imports: [BibleVersionPickerComponent] },
      add: { imports: [VersionPickerStub] },
    });

    const fixture = TestBed.createComponent(BibleSearchSheetComponent);
    fixture.componentRef.setInput('version', 'kjv');
    fixture.componentRef.setInput('currentBook', { bookNumber: 43, name: 'John', chapters: 2 });
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    localStorage.removeItem('ct_web_bible_search_recents_v1');
    searchSemantic.mockReset();
    resolveSearchHitsInVersion.mockClear();
    loadVersion.mockClear();
    getJson.mockReset();
    launchBibleSearch.mockReset();
  });

  it('allows 1-character queries instead of showing a 2-character hint', async () => {
    searchSemantic.mockResolvedValue({ results: [] });
    const fixture = setup();
    fixture.componentInstance.query.set('a');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.hint-msg')).toBeNull();
    expect(searchSemantic).toHaveBeenCalledWith('a', 25);
  });

  it('jumps directly when query parses as a scripture reference', async () => {
    const fixture = setup();
    const jumpSpy = vi.fn();
    fixture.componentInstance.jumpTo.subscribe(jumpSpy);

    fixture.componentInstance.query.set('John 3:16');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    expect(jumpSpy).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3, verse: 16 });
    expect(searchSemantic).not.toHaveBeenCalled();
  });

  it('falls back to current book scan without offline banner when backend search fails', async () => {
    searchSemantic.mockRejectedValue(new Error('offline'));
    getJson.mockResolvedValue([{ verse: 16, text: 'For God so loved the world.' }]);
    const fixture = setup();

    fixture.componentInstance.query.set('loved');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.fallback-notice')).toBeNull();
    expect(root.querySelector('.result-row')?.textContent).toContain('For God so loved');
  });

  it('shows error state when both backend and offline chapter scans fail', async () => {
    searchSemantic.mockRejectedValue(new Error('offline'));
    getJson.mockRejectedValue(new Error('network error'));
    const fixture = setup();

    fixture.componentInstance.query.set('loved');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to search right now',
    );
  });

  it('clears query, results, and notices safely', async () => {
    searchSemantic.mockResolvedValue({
      results: [{ bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'Found verse' }],
    });
    const fixture = setup();

    fixture.componentInstance.query.set('found');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.result-row')).toHaveLength(1);

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.clear-btn')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('');
    expect(fixture.componentInstance.results()).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('.result-row')).toBeNull();
  });

  it('launches Ask AI with the matched verse references', async () => {
    searchSemantic.mockResolvedValue({
      results: [
        { bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'For God so loved the world.' },
      ],
    });
    const fixture = setup();
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);

    fixture.componentInstance.query.set('loved');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    const askBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.ask-ai-btn',
    ) as HTMLButtonElement;
    expect(askBtn).toBeTruthy();
    expect(askBtn.textContent).toContain('Ask AI about these verses');
    askBtn.click();

    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(launchBibleSearch).toHaveBeenCalledWith({
      userQuery: 'loved',
      references: ['John 3:16'],
    });
  });

  it('renders saved recent searches and submits a picked recent term', async () => {
    localStorage.setItem('ct_web_bible_search_recents_v1', JSON.stringify(['grace', 'mercy']));
    searchSemantic.mockResolvedValue({ results: [] });
    const fixture = setup();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('grace');
    expect(root.textContent).toContain('mercy');

    fixture.componentInstance.submitRecent('grace');
    await Promise.resolve();
    expect(searchSemantic).toHaveBeenCalledWith('grace', 25);
  });

  it('restores query and results after the popup is closed and reopened', async () => {
    searchSemantic.mockResolvedValue({
      results: [{ bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'Found verse' }],
    });
    const first = setup();
    first.componentInstance.query.set('found');
    await first.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    first.destroy();

    const second = TestBed.createComponent(BibleSearchSheetComponent);
    second.componentRef.setInput('version', 'kjv');
    second.componentRef.setInput('currentBook', { bookNumber: 43, name: 'John', chapters: 2 });
    second.detectChanges();
    expect(second.componentInstance.query()).toBe('found');
    expect((second.nativeElement as HTMLElement).querySelectorAll('.result-row')).toHaveLength(1);
  });

  it('filters cached results by scope without querying again', async () => {
    searchSemantic.mockResolvedValue({
      results: [
        { bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'NT verse' },
        { bookNumber: 19, bookName: 'Psalms', chapter: 23, verse: 1, text: 'OT verse' },
      ],
    });
    const fixture = setup();
    fixture.componentInstance.query.set('verse');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    expect(fixture.componentInstance.results()).toHaveLength(2);

    fixture.componentInstance.scope.set('ot');
    expect(fixture.componentInstance.results().map((r) => r.bookNumber)).toEqual([19]);
    fixture.componentInstance.scope.set('book');
    expect(fixture.componentInstance.results().map((r) => r.bookNumber)).toEqual([43]);
    expect(searchSemantic).toHaveBeenCalledTimes(1);
  });

  it('updates the visible scope controls without rerunning a search', async () => {
    searchSemantic.mockResolvedValue({ results: [] });
    const fixture = setup();
    const root = fixture.nativeElement as HTMLElement;
    const currentBookScope = [...root.querySelectorAll<HTMLButtonElement>('.scope-row button')]
      .find((button) => button.textContent?.trim() === 'John')!;

    expect(root.querySelector('[aria-label="Search scope"]')).toBeTruthy();
    expect(currentBookScope.getAttribute('aria-pressed')).toBe('false');
    currentBookScope.click();
    fixture.detectChanges();

    expect(currentBookScope.getAttribute('aria-pressed')).toBe('true');
    expect(currentBookScope.classList.contains('active')).toBe(true);
    expect(searchSemantic).not.toHaveBeenCalled();
  });

  it('translates cached semantic results after switching the search version', async () => {
    searchSemantic.mockResolvedValue({
      results: [{ bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'Found verse' }],
    });
    const fixture = setup();
    fixture.componentInstance.query.set('found');
    await fixture.componentInstance.runSearch(new Event('submit', { cancelable: true }));
    resolveSearchHitsInVersion.mockClear();

    await fixture.componentInstance.onVersionChange('ESV');

    expect(fixture.componentInstance.activeVersion()).toBe('esv');
    expect(resolveSearchHitsInVersion).toHaveBeenCalledWith(
      [{ bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, endVerse: null, kind: undefined, reference: undefined, text: 'Found verse' }],
      'esv',
    );
    expect(fixture.componentInstance.translating()).toBe(false);
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { HeaderSlotService } from '../../../core/services/header-slot.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { ReaderFullscreenService } from '../../../core/services/reader-fullscreen.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { BookHighlightsService } from '../../books/services/book-highlights.service';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { ArticlesService } from '../services/articles.service';
import { By } from '@angular/platform-browser';
import { ScriptureVerseSheetComponent } from '../../books/components/scripture-verse-sheet.component';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { BibleVersionSelectionService } from '../../../core/services/bible-version-selection.service';
import { OnlineBibleService } from '../../bible/services/online-bible.service';
import { ArticleReaderComponent } from './article-reader.component';

function stubViewportDimensions(vp: HTMLElement, pages: number, gapPx = 44, stepWidth = 500): ReturnType<typeof vi.fn> {
  Object.defineProperty(vp, 'clientWidth', { configurable: true, value: stepWidth - gapPx });
  Object.defineProperty(vp, 'scrollWidth', { configurable: true, value: pages * stepWidth - gapPx });
  const scrollTo = vi.fn();
  Object.defineProperty(vp, 'scrollTo', { configurable: true, value: scrollTo });
  return scrollTo;
}

describe('ArticleReaderComponent parity', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let queryParamMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const fetchArticle = vi.fn();
  const articlePublicUrl = vi.fn(() => 'https://example.com/articles/a1');
  const collections = {
    key: (lang: string, id: string) => `${lang.toLowerCase()}:${id}`,
    get: vi.fn(() => ({})),
    start: vi.fn(),
    position: vi.fn(),
    favourite: vi.fn(),
    later: vi.fn(),
    states: signal({}),
    guestAvailable: signal(false),
  };
  const screen = {
    isCompact: signal(false),
    isMediumOrExpanded: signal(true),
    screenClass: signal('expanded'),
  };
  const appearance = {
    paperTheme: signal('paper'),
    bookMargin: signal('normal'),
    bookAlign: signal('left'),
    fontSize: signal(18),
    lineHeight: signal(1.6),
    letterSpacing: signal(0),
    fontId: signal('default'),
    activeFont: signal({ cssFamily: 'serif' }),
    singleColPaginated: signal(false),
    effectiveColumns: vi.fn(() => 1),
    stepFontSize: vi.fn(),
  };
  const readerFullscreen = {
    registerReader: vi.fn(() => () => {}),
    setFullscreen: vi.fn(),
    noteActivity: vi.fn(),
  };
  const headerSlot = {
    setTemplates: vi.fn(),
    clear: vi.fn(),
  };
  const toast = { show: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'a1' }));
    queryParamMap$ = new BehaviorSubject(convertToParamMap({ lang: 'en' }));
    appearance.singleColPaginated.set(false);
    appearance.effectiveColumns.mockReturnValue(1);
    collections.get.mockReturnValue({});
    fetchArticle.mockResolvedValue({
      id: 'a1',
      title: 'Grace Alone',
      author: 'Test Author',
      date: '2026-01-01',
      lines: [{ line: 1, text: 'Body paragraph.' }],
    });

    await TestBed.configureTestingModule({
      imports: [ArticleReaderComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$, queryParamMap: queryParamMap$ } },
        { provide: ArticlesService, useValue: { fetchArticle, articlePublicUrl } },
        { provide: ArticleCollectionsService, useValue: collections },
        { provide: BookHighlightsService, useValue: { textRanges: signal({}), rangesForLine: () => [] } },
        { provide: ScreenClassService, useValue: screen },
        { provide: ReaderAppearanceService, useValue: appearance },
        { provide: ReaderFullscreenService, useValue: readerFullscreen },
        { provide: HeaderSlotService, useValue: headerSlot },
        { provide: ToastService, useValue: toast },
        { provide: ReleaseDataService, useValue: { getJson: vi.fn().mockResolvedValue([]) } },
        {
          provide: BibleVersionSelectionService,
          useValue: {
            getPrimaryVersion: () => 'nasb',
            selectedVersionsSignal: () => signal(['nasb']),
          },
        },
        { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false, fetchChapter: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('refreshes spread metrics before restoring the saved paginated page', async () => {
    vi.useFakeTimers();
    appearance.singleColPaginated.set(true);
    collections.get.mockReturnValue({ progress: { session: 's1', started: 1, percent: 50 } });

    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    const vp = fixture.nativeElement.querySelector('.spread-viewport') as HTMLElement;
    const scrollTo = stubViewportDimensions(vp, 5);

    vi.advanceTimersByTime(120);
    fixture.detectChanges();

    expect(fixture.componentInstance.spreadTotalPages()).toBe(5);
    expect(fixture.componentInstance.spreadPage()).toBe(3);
    expect(scrollTo).toHaveBeenCalledWith({ left: 1000, top: 0, behavior: 'auto' });
    expect(fixture.componentInstance.readingProgress()).toBe(50);
  });

  it('cancels pending spread restoration when the reader is destroyed', async () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    appearance.singleColPaginated.set(true);
    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    const vp = fixture.nativeElement.querySelector('.spread-viewport') as HTMLElement;
    const scrollTo = stubViewportDimensions(vp, 5);
    fixture.destroy();
    vi.advanceTimersByTime(200);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('renders the top reading progress bar and updates it for paginated spreads', async () => {
    appearance.singleColPaginated.set(true);

    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.article()).not.toBeNull());
    fixture.detectChanges();

    const vp = fixture.nativeElement.querySelector('.spread-viewport') as HTMLElement;
    stubViewportDimensions(vp, 5);

    const bar = fixture.nativeElement.querySelector('.reading-progress-track') as HTMLElement | null;
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute('role')).toBe('progressbar');

    fixture.componentInstance.spreadTotalPages.set(5);
    fixture.componentInstance.goToSpreadPage(3);
    fixture.detectChanges();

    expect(fixture.componentInstance.readingProgress()).toBe(50);
    expect(bar?.getAttribute('aria-valuenow')).toBe('50');
    const fill = fixture.nativeElement.querySelector('.reading-progress-fill') as HTMLElement;
    expect(fill.style.width).toBe('50%');
  });

  it('shows a retry button on load failure and reloads the article when clicked', async () => {
    fetchArticle.mockRejectedValueOnce(new Error('Network down'));

    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.error()).toBe('Network down'));
    fixture.detectChanges();

    const retryBtn = fixture.nativeElement.querySelector('.retry-btn') as HTMLButtonElement | null;
    expect(retryBtn).not.toBeNull();
    expect(retryBtn?.textContent).toContain('Retry');

    retryBtn?.click();
    await vi.waitFor(() => expect(fixture.componentInstance.article()?.title).toBe('Grace Alone'));
    fixture.detectChanges();
    expect(fetchArticle).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.error()).toBeNull();
  });

  it('renders the end-of-article footer after the article body with a share action', async () => {
    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.article()).not.toBeNull());
    fixture.detectChanges();

    const articleEl = fixture.nativeElement.querySelector('article.article-body') as HTMLElement;
    const footerEl = fixture.nativeElement.querySelector('footer.article-footer') as HTMLElement | null;
    expect(footerEl).not.toBeNull();
    expect(articleEl.nextElementSibling).toBe(footerEl);
    expect(footerEl?.textContent).toContain('End of article');

    const shareSpy = vi.spyOn(fixture.componentInstance, 'shareArticle').mockResolvedValue();
    const shareBtn = footerEl?.querySelector('.footer-share-btn') as HTMLButtonElement | null;
    expect(shareBtn).not.toBeNull();
    shareBtn?.click();
    expect(shareSpy).toHaveBeenCalledOnce();
  });

  it('preserves Unicode words in defineSelection() and lookupFromSelection()', async () => {
    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.article()).not.toBeNull());

    fixture.componentInstance.selectionAnchor.set({
      scopeKey: 'en:a1',
      line: 1,
      start: 0,
      end: 10,
      text: 'நம்பிக்கை, என்பது',
      rect: { top: 0, left: 0, width: 10, height: 10, bottom: 10, right: 10 },
    } as never);
    fixture.componentInstance.defineSelection();
    expect(fixture.componentInstance.lookupWord()).toBe('நம்பிக்கை');

    const getSelectionSpy = vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'ἀγάπη! ἐστίν',
    } as unknown as Selection);
    fixture.componentInstance.lookupFromSelection();
    expect(fixture.componentInstance.lookupWord()).toBe('ἀγάπη');

    getSelectionSpy.mockReturnValue({
      toString: () => 'שָׁלוֹם.',
    } as unknown as Selection);
    fixture.componentInstance.lookupFromSelection();
    expect(fixture.componentInstance.lookupWord()).toBe('שָׁלוֹם');
  });

  it('passes active article language to app-scripture-verse-sheet', async () => {
    queryParamMap$.next(convertToParamMap({ lang: 'ta' }));
    const fixture = TestBed.createComponent(ArticleReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.lang()).toBe('ta'));

    fixture.componentInstance.activeScriptureRef.set({
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      startVerse: 16,
      raw: 'John 3:16',
    } as never);
    fixture.detectChanges();

    const sheetDe = fixture.debugElement.query(By.directive(ScriptureVerseSheetComponent));
    expect(sheetDe).not.toBeNull();
    expect((sheetDe.componentInstance as ScriptureVerseSheetComponent).language()).toBe('ta');
  });
});

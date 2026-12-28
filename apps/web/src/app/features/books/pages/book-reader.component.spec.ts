import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { HeaderSlotService } from '../../../core/services/header-slot.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { ReaderFullscreenService } from '../../../core/services/reader-fullscreen.service';
import { BookToc } from '../models/book.model';
import { BookHighlightsService } from '../services/book-highlights.service';
import { BooksService } from '../services/books.service';
import { ScriptureRefParserService } from '../services/scripture-ref-parser.service';
import { BookReaderComponent } from './book-reader.component';

const SAMPLE_TOC: BookToc = {
  id: 'b1',
  title: 'Foundations',
  author: 'Zac Poonen',
  chapters: [
    {
      chapterIndex: 1,
      title: 'The New Covenant',
      startPage: 1,
      endPage: 12,
      subtitles: [
        { title: 'Grace and Truth', pageNumber: 4, lineNumber: 1 },
      ],
    },
    {
      chapterIndex: 2,
      title: 'Walking in Humility',
      startPage: 13,
      endPage: 24,
    },
  ],
};

describe('BookReaderComponent UI elements', () => {
  let fixture: ComponentFixture<BookReaderComponent>;
  let saveNote: ReturnType<typeof vi.fn>;
  let noteFor: ReturnType<typeof vi.fn>;
  let addRange: ReturnType<typeof vi.fn>;
  let clearRange: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
      };
    }
    saveNote = vi.fn();
    noteFor = vi.fn(() => 'Existing reflection');
    addRange = vi.fn();
    clearRange = vi.fn();

    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'b1' }));
    const queryParamMap$ = new BehaviorSubject(convertToParamMap({ chapter: '1' }));

    await TestBed.configureTestingModule({
      imports: [BookReaderComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$, queryParamMap: queryParamMap$ } },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        { provide: HeaderSlotService, useValue: { setTemplates: vi.fn(), clear: vi.fn() } },
        { provide: WebAnalyticsService, useValue: { trackFeatureAction: vi.fn() } },
        {
          provide: ScreenClassService,
          useValue: {
            isCompact: signal(false),
            isDesktop: signal(true),
            isMediumOrExpanded: signal(true),
            isExpanded: signal(true),
            collapseAppBarActions: signal(false),
            collapseReaderActions: signal(false),
            screenClass: signal('expanded'),
          },
        },
        {
          provide: ReaderAppearanceService,
          useValue: {
            paperTheme: signal('paper'),
            bookMargin: signal('normal'),
            bookColumns: signal(1),
            bookAlign: signal('left'),
            fontSize: signal(18),
            lineHeight: signal(1.6),
            letterSpacing: signal(0),
            fontId: signal('default'),
            activeFont: signal({ cssFamily: 'serif' }),
            singleColPaginated: signal(false),
            effectiveColumns: vi.fn(() => 1),
            stepFontSize: vi.fn(),
          },
        },
        {
          provide: ReaderFullscreenService,
          useValue: { registerReader: vi.fn(() => () => {}), setFullscreen: vi.fn(), noteActivity: vi.fn() },
        },
        {
          provide: BooksService,
          useValue: {
            catalog: signal([{ id: 'b1', title: 'Foundations', author: 'Zac Poonen', lang: 'en' }]),
            progressMap: signal({}),
            loadCatalog: vi.fn().mockResolvedValue(undefined),
            inferBookLanguage: () => 'en',
            fetchToc: vi.fn().mockResolvedValue(SAMPLE_TOC),
            fetchChapter: vi.fn().mockResolvedValue([
              { line: 0, page: 1, text: 'First paragraph of chapter one.' },
              { line: 1, page: 4, text: 'Grace and truth came through Jesus Christ.' },
            ]),
            saveProgress: vi.fn(),
            coverUrls: () => [],
          },
        },
        {
          provide: BookHighlightsService,
          useValue: {
            highlights: signal([]),
            bookmarks: signal([]),
            textRanges: signal({}),
            rangesForLine: () => [],
            colorFor: () => null,
            noteFor,
            saveNote,
            setHighlight: vi.fn(),
            toggleBookmark: vi.fn(),
            addRange,
            clearRange,
          },
        },
        {
          provide: ScriptureRefParserService,
          useValue: {
            localizedVersion: signal(0),
            ensureLocalizedNamesLoaded: vi.fn().mockResolvedValue(undefined),
            parse: (text: string) => [{ text }],
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BookReaderComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.toc()).not.toBeNull());
    fixture.detectChanges();
  });

  it('surfaces chapter page ranges and expandable TOC subsections in the desktop sidebar', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.sidebar-pages')?.textContent?.trim()).toBe('p. 1–12');
    const subItem = el.querySelector('.sidebar-sub-item');
    expect(subItem).toBeTruthy();
    expect(subItem?.textContent).toContain('Grace and Truth');
    expect(subItem?.textContent).toContain('p. 4');

    const toggleBtn = el.querySelector<HTMLButtonElement>('.sidebar-expand-btn');
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
    toggleBtn?.click();
    fixture.detectChanges();
    expect(el.querySelector('.sidebar-sub-item')).toBeNull();
  });

  it('renders paragraph context preview, character count, and Delete button in Paragraph Note modal', () => {
    fixture.componentInstance.selectedIndex.set(0);
    fixture.componentInstance.openNoteEditor();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.note-context-preview')?.textContent?.trim()).toBe(
      'First paragraph of chapter one.',
    );
    expect(el.querySelector('.note-char-count')?.textContent?.trim()).toBe('19 characters');

    const deleteBtn = el.querySelector<HTMLButtonElement>('.note-delete-btn');
    expect(deleteBtn).toBeTruthy();
    deleteBtn?.click();
    expect(saveNote).toHaveBeenCalledWith(
      'b1',
      1,
      0,
      'First paragraph of chapter one.',
      '',
    );
    expect(fixture.componentInstance.showNoteModal()).toBe(false);
  });

  it('supports multi-sentence tap selection with floatingSheet VerseActionBar (without Ask AI)', () => {
    const el = fixture.nativeElement as HTMLElement;
    const sentences = Array.from(el.querySelectorAll<HTMLElement>('.sentence-span'));
    expect(sentences.length).toBeGreaterThanOrEqual(2);

    sentences[0].click();
    fixture.detectChanges();

    expect(sentences[0].classList.contains('sentence-selected')).toBe(true);
    expect(el.querySelector('.sel-popover.floating-sheet')).toBeTruthy();
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected sentence');
    expect(el.querySelector('.dock-action[aria-label="Ask AI"]')).toBeNull();
    expect(el.querySelector('.dock-action[aria-label="Note"]')).toBeTruthy();
    expect(el.querySelector('.dock-action[aria-label="Copy"]')).toBeTruthy();
    expect(el.querySelector('.dock-action[aria-label="Share"]')).toBeTruthy();

    sentences[1].click();
    fixture.detectChanges();
    expect(el.querySelector('.dock-heading-copy strong')?.textContent?.trim()).toBe('Selected sentences');

    const firstSwatch = el.querySelector<HTMLButtonElement>('.dock-swatch');
    firstSwatch?.click();
    fixture.detectChanges();

    expect(addRange).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.sel-popover')).toBeNull();

    // Test toggle off, clear highlight, copy, share, and sentence note save + Ctrl+Enter
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    sentences[0].click();
    fixture.detectChanges();
    sentences[0].click();
    fixture.detectChanges();
    expect(el.querySelector('.sel-popover')).toBeNull();

    sentences[0].click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.dock-action[aria-label="Copy"]')?.click();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('First paragraph of chapter one.'));
    fixture.detectChanges();

    sentences[0].click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.dock-action[aria-label="Share"]')?.click();
    fixture.detectChanges();
    expect(el.querySelector('.sel-popover')).toBeNull();

    sentences[0].click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.dock-action[aria-label="Note"]')?.click();
    fixture.detectChanges();
    const textarea = el.querySelector<HTMLTextAreaElement>('.note-textarea')!;
    textarea.value = 'Updated sentence note';
    textarea.dispatchEvent(new Event('input'));
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(saveNote).toHaveBeenCalledWith('b1', 1, 0, 'First paragraph of chapter one.', 'Updated sentence note');

    fixture.componentInstance.selectedIndex.set(0);
    fixture.componentInstance.onInlineClearHighlight();
    fixture.componentInstance.onInlineCopy();
    fixture.componentInstance.clearInlineSelection();
  });
});

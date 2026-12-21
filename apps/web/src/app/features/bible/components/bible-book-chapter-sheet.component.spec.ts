import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BibleReaderStateService } from '../services/bible-reader-state.service';
import { BibleBookChapterSheetComponent } from './bible-book-chapter-sheet.component';

describe('BibleBookChapterSheetComponent', () => {
  const genesis = { bookNumber: 1, name: 'Genesis', chapters: 50 };
  const john = { bookNumber: 43, name: 'John', chapters: 21 };
  const loadVersesForChapter = vi.fn();

  function createSheet(initialTab: 'books' | 'chapters' | 'verses' = 'books') {
    TestBed.configureTestingModule({
      imports: [BibleBookChapterSheetComponent],
      providers: [{ provide: BibleReaderStateService, useValue: { loadVersesForChapter } }],
    });
    const fixture = TestBed.createComponent(BibleBookChapterSheetComponent);
    fixture.componentRef.setInput('books', [genesis, john]);
    fixture.componentRef.setInput('currentBook', genesis);
    fixture.componentRef.setInput('currentChapter', 30);
    fixture.componentRef.setInput('initialTab', initialTab);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => loadVersesForChapter.mockReset());
  afterEach(() => TestBed.resetTestingModule());

  it('resets an out-of-range chapter when changing books and selects a verse', async () => {
    loadVersesForChapter.mockResolvedValue([{ verse: 16, text: 'For God so loved the world.' }]);
    const fixture = createSheet();
    const sheet = fixture.componentInstance;
    const selected = vi.fn();
    sheet.selectionApplied.subscribe(selected);
    sheet.pickBook(john);
    expect(sheet.draftChapter()).toBe(1);
    expect(sheet.pickerTab()).toBe('chapters');
    expect(sheet.chapterNumbers()).toHaveLength(21);
    sheet.pickChapter(3);
    await Promise.resolve();
    fixture.detectChanges();
    expect(loadVersesForChapter).toHaveBeenCalledWith(43, 3);
    expect(sheet.pickerTab()).toBe('verses');
    expect(sheet.pickerVerses()).toHaveLength(1);
    sheet.apply(43, 3, 16);
    expect(selected).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3, verse: 16 });
  });

  it('shows a retry after a verse request fails and recovers on retry', async () => {
    loadVersesForChapter.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    const fixture = createSheet('verses');
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Unable to load verses');
    fixture.componentInstance.openVersesTab();
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.componentInstance.versesError()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No verses found');
  });

  it('ignores a previous request after the book changes', async () => {
    let resolve!: (verses: { verse: number; text: string }[]) => void;
    loadVersesForChapter.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    const fixture = createSheet('verses');
    fixture.componentInstance.pickBook(john);
    resolve([{ verse: 1, text: 'Old result' }]);
    await Promise.resolve();
    expect(fixture.componentInstance.pickerVerses()).toEqual([]);
    expect(fixture.componentInstance.pickerTab()).toBe('chapters');
  });
});

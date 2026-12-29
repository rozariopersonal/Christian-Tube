import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { vi } from 'vitest';
import { BibleBookmark } from '../models/bible.model';
import { BibleService } from '../services/bible.service';
import { BibleBookmarksSheetComponent } from './bible-bookmarks-sheet.component';

const SAMPLE_BOOKMARKS: BibleBookmark[] = [
  {
    key: '43:3:16',
    bookNumber: 43,
    bookName: 'John',
    chapter: 3,
    verse: 16,
    text: 'For God so loved the world.',
    createdAt: '2026-01-01T00:00:00Z',
  },
  {
    key: '19:23:1',
    bookNumber: 19,
    bookName: 'Psalms',
    chapter: 23,
    verse: 1,
    text: 'The Lord is my shepherd.',
    createdAt: '2026-01-02T00:00:00Z',
  },
];

describe('BibleBookmarksSheetComponent', () => {
  function setup(bookmarks: BibleBookmark[], notes: Record<string, string> = {}) {
    const bookmarksSig = signal<BibleBookmark[]>([...bookmarks]);
    const notesSig = signal<Record<string, string>>({ ...notes });
    const toggleBookmark = vi.fn((verse: { verse: number }, loc: { bookNumber: number; chapter: number }) => {
      const key = `${loc.bookNumber}:${loc.chapter}:${verse.verse}`;
      bookmarksSig.update((list) => list.filter((b) => b.key !== key));
    });
    const saveNote = vi.fn((verseNum: number, text: string, loc: { bookNumber: number; chapter: number }) => {
      const key = `${loc.bookNumber}:${loc.chapter}:${verseNum}`;
      notesSig.update((map) => {
        const next = { ...map };
        if (!text.trim()) delete next[key];
        else next[key] = text;
        return next;
      });
    });

    TestBed.configureTestingModule({
      imports: [BibleBookmarksSheetComponent],
      providers: [
        {
          provide: BibleService,
          useValue: {
            bookmarks: bookmarksSig,
            notes: notesSig,
            books: () => [
              { bookNumber: 43, name: 'John', chapters: 21 },
              { bookNumber: 19, name: 'Psalms', chapters: 150 },
            ],
            toggleBookmark,
            saveNote,
          },
        },
      ],
    });

    const fixture: ComponentFixture<BibleBookmarksSheetComponent> = TestBed.createComponent(
      BibleBookmarksSheetComponent,
    );
    fixture.componentRef.setInput('bookmarks', bookmarks);
    fixture.componentRef.setInput('notes', notes);
    fixture.detectChanges();
    return { fixture, toggleBookmark, saveNote };
  }

  it('shows empty state when there are no bookmarks', () => {
    const { fixture } = setup([]);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.empty-title')?.textContent).toContain('No bookmarks yet');
    expect(root.querySelector('.clear-all-btn')).toBeNull();
  });

  it('filters bookmarks by reference or verse text and clears filter', () => {
    const { fixture } = setup(SAMPLE_BOOKMARKS);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.ref-row')).toHaveLength(2);

    fixture.componentInstance.filterQuery.set('shepherd');
    fixture.detectChanges();
    expect(root.querySelectorAll('.ref-row')).toHaveLength(1);
    expect(root.querySelector('.row-ref')?.textContent).toContain('Psalms 23:1');

    fixture.componentInstance.filterQuery.set('nonexistent');
    fixture.detectChanges();
    expect(root.querySelector('.empty-title')?.textContent).toContain('No matching bookmarks');

    root.querySelector<HTMLButtonElement>('.clear-filter-btn')!.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.ref-row')).toHaveLength(2);
  });

  it('emits jumpTo with bookNumber, chapter, and verse on row click', () => {
    const { fixture } = setup(SAMPLE_BOOKMARKS);
    const spy = vi.fn();
    fixture.componentInstance.jumpTo.subscribe(spy);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.row-main')!
      .click();
    expect(spy).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3, verse: 16 });
  });

  it('requires inline confirmation before removing a single bookmark', () => {
    const { fixture, toggleBookmark } = setup(SAMPLE_BOOKMARKS);
    const removedSpy = vi.fn();
    fixture.componentInstance.removed.subscribe(removedSpy);
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector<HTMLButtonElement>('[aria-label="Remove bookmark John 3:16"]')!.click();
    fixture.detectChanges();
    expect(removedSpy).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>('[aria-label="Confirm remove John 3:16"]')!.click();
    fixture.detectChanges();
    expect(removedSpy).toHaveBeenCalledWith(SAMPLE_BOOKMARKS[0]);
    expect(toggleBookmark).toHaveBeenCalledOnce();
    expect(root.querySelector('.toast-msg')?.textContent).toContain('Bookmark removed');
  });

  it('requires confirmation before clearing all bookmarks', () => {
    const { fixture, toggleBookmark } = setup(SAMPLE_BOOKMARKS);
    const clearedSpy = vi.fn();
    fixture.componentInstance.clearedAll.subscribe(clearedSpy);
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector<HTMLButtonElement>('.clear-all-btn')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(clearedSpy).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>('.confirm-actions ca-button[variant="danger"] button')!.click();
    fixture.detectChanges();
    expect(clearedSpy).toHaveBeenCalledOnce();
    expect(toggleBookmark).toHaveBeenCalledTimes(2);
    expect(root.querySelector('.toast-msg')?.textContent).toContain('All bookmarks cleared');
  });

  it('switches to Notes tab, filters notes, jumps, and deletes with confirmation', () => {
    const { fixture, saveNote } = setup(SAMPLE_BOOKMARKS, {
      '43:3:16': 'Gospel summary verse',
      '19:23:1': 'Trust in the Lord',
    });
    const jumpSpy = vi.fn();
    const noteRemovedSpy = vi.fn();
    fixture.componentInstance.jumpTo.subscribe(jumpSpy);
    fixture.componentInstance.noteRemoved.subscribe(noteRemovedSpy);
    const root = fixture.nativeElement as HTMLElement;

    root.querySelector<HTMLButtonElement>('#tab-notes')!.click();
    fixture.detectChanges();
    expect(root.querySelector('#tab-notes')?.getAttribute('aria-selected')).toBe('true');
    expect(root.querySelectorAll('.ref-row')).toHaveLength(2);

    fixture.componentInstance.filterQuery.set('gospel');
    fixture.detectChanges();
    expect(root.querySelectorAll('.ref-row')).toHaveLength(1);
    expect(root.querySelector('.row-ref')?.textContent).toContain('John 3:16');

    root.querySelector<HTMLButtonElement>('.row-main')!.click();
    expect(jumpSpy).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3, verse: 16 });

    root.querySelector<HTMLButtonElement>('[aria-label="Delete note John 3:16"]')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[aria-label="Confirm delete note John 3:16"]')!.click();
    fixture.detectChanges();
    expect(noteRemovedSpy).toHaveBeenCalledWith('43:3:16');
    expect(saveNote).toHaveBeenCalledWith(16, '', {
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
    });
  });

  it('shows empty state on Notes tab when there are no notes', () => {
    const { fixture } = setup([], {});
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('#tab-notes')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.empty-title')?.textContent).toContain('No notes yet');
  });
});

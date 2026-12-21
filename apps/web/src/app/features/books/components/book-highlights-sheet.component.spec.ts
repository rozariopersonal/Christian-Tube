import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BookHighlightsSheetComponent } from './book-highlights-sheet.component';

describe('BookHighlightsSheetComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookHighlightsSheetComponent],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders ARIA tablist/tabs/tabpanel and filters highlights and bookmarks', () => {
    const fixture = TestBed.createComponent(BookHighlightsSheetComponent);
    fixture.componentRef.setInput('highlights', [
      {
        key: 'b1:1:1',
        bookId: 'b1',
        chapterIndex: 1,
        line: 1,
        text: 'Grace alone saves',
        color: '#FEF08A',
        note: 'Key truth',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        key: 'b1:2:3',
        bookId: 'b1',
        chapterIndex: 2,
        line: 3,
        text: 'Walk in the light',
        color: '#BBF7D0',
        createdAt: '2026-01-02T00:00:00.000Z',
      },
    ]);
    fixture.componentRef.setInput('bookmarks', [
      {
        key: 'b1:4',
        bookId: 'b1',
        chapterIndex: 4,
        chapterTitle: 'The Narrow Way',
        createdAt: '2026-01-03T00:00:00.000Z',
      },
    ]);
    fixture.detectChanges();

    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    expect(tabs.length).toBe(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="tabpanel"]')?.id).toBe(
      'nb-panel-highlights',
    );

    const comp = fixture.componentInstance;
    comp.filterQuery.set('grace');
    fixture.detectChanges();
    expect(comp.filteredHighlights()).toHaveLength(1);
    expect(comp.filteredHighlights()[0].text).toContain('Grace');

    const removedSpy = vi.fn();
    comp.removed.subscribe(removedSpy);
    const deleteBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Remove highlight"]',
    ) as HTMLButtonElement;
    deleteBtn.click();
    expect(removedSpy).toHaveBeenCalledTimes(1);

    comp.switchTab('bookmarks');
    fixture.detectChanges();
    expect(comp.filterQuery()).toBe('');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="tabpanel"]')?.id).toBe(
      'nb-panel-bookmarks',
    );

    const bmRemovedSpy = vi.fn();
    comp.bookmarkRemoved.subscribe(bmRemovedSpy);
    const bmDeleteBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Remove bookmark"]',
    ) as HTMLButtonElement;
    bmDeleteBtn.click();
    expect(bmRemovedSpy).toHaveBeenCalledTimes(1);
  });
});

import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BibleSidebarComponent } from './bible-sidebar.component';

describe('BibleSidebarComponent', () => {
  const books = [
    { bookNumber: 1, name: 'Genesis', chapters: 3 },
    { bookNumber: 2, name: 'Exodus', chapters: 2 },
    { bookNumber: 43, name: 'John', chapters: 4 },
  ];

  function createSidebar(inDrawer = false) {
    TestBed.configureTestingModule({ imports: [BibleSidebarComponent] });
    const fixture = TestBed.createComponent(BibleSidebarComponent);
    fixture.componentRef.setInput('books', books);
    fixture.componentRef.setInput('currentBookNumber', 1);
    fixture.componentRef.setInput('currentChapter', 2);
    fixture.componentRef.setInput('inDrawer', inDrawer);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => localStorage.removeItem('bible_nav_pinned'));
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('bible_nav_pinned');
  });

  it('pins the navigator and restores the preference', () => {
    const fixture = createSidebar();
    const sidebar = fixture.componentInstance;
    expect(sidebar.isOpen()).toBe(false);
    sidebar.togglePin();
    fixture.detectChanges();
    expect(localStorage.getItem('bible_nav_pinned')).toBe('1');
    expect(sidebar.isOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('[aria-label="Genesis chapter 2"]')?.getAttribute('aria-current')).toBe('page');
    sidebar.togglePin();
    expect(localStorage.getItem('bible_nav_pinned')).toBe('0');
  });

  it('filters testaments and names, expands books, and emits chapter selection', () => {
    const fixture = createSidebar(true);
    const sidebar = fixture.componentInstance;
    const selected = vi.fn();
    sidebar.selectChapter.subscribe(selected);
    sidebar.testament.set('nt');
    fixture.detectChanges();
    expect(sidebar.filteredBooks()).toEqual([books[2]]);
    sidebar.toggleBook(43);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[aria-label="John chapter 3"]') as HTMLButtonElement).click();
    expect(selected).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3 });
    sidebar.toggleBook(43);
    expect(sidebar.activeExpandedBook()).toBe(-1);
    sidebar.testament.set('ot');
    sidebar.filter.set(' exo ');
    expect(sidebar.filteredBooks()).toEqual([books[1]]);
    sidebar.filter.set('missing');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')?.textContent).toContain('No matching books');
  });
});

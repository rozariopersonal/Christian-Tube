import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BibleBook } from '../models/bible.model';
import { BibleSearchSession } from '../services/bible-search-session.service';
import { BibleReaderSearchControlsComponent } from './bible-reader-search-controls.component';
import { BibleSearchHit } from './bible-search-sheet.component';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { BibleSearchSheetComponent } from './bible-search-sheet.component';

@Component({ selector: 'app-search-input', standalone: true, template: '' })
class SearchInputStub {
  readonly label = input('');
  readonly placeholder = input('');
  readonly value = input('');
  readonly submitButton = input(false);
  readonly inlineSubmitIcon = input(false);
  readonly valueChange = output<string>();
}

@Component({ selector: 'app-bible-search-sheet', standalone: true, template: '' })
class BibleSearchSheetStub {
  readonly version = input('');
  readonly currentBook = input<BibleBook>({ bookNumber: 43, name: 'John', chapters: 21 });
  readonly jumpTo = output<Pick<BibleSearchHit, 'bookNumber' | 'chapter' | 'verse'>>();
  readonly closed = output<void>();
}

describe('BibleReaderSearchControlsComponent', () => {
  function setup(buttonOnly = false) {
    const session = new BibleSearchSession();
    TestBed.configureTestingModule({
      imports: [BibleReaderSearchControlsComponent],
      providers: [{ provide: BibleSearchSession, useValue: session }],
    });
    TestBed.overrideComponent(BibleReaderSearchControlsComponent, {
      remove: { imports: [SearchInputComponent, BibleSearchSheetComponent] },
      add: { imports: [SearchInputStub, BibleSearchSheetStub] },
    });

    const fixture = TestBed.createComponent(BibleReaderSearchControlsComponent);
    fixture.componentRef.setInput('version', 'kjv');
    fixture.componentRef.setInput('currentBook', {
      bookNumber: 43,
      name: 'John',
      chapters: 21,
    });
    fixture.componentRef.setInput('buttonOnly', buttonOnly);
    fixture.detectChanges();
    return { fixture, session };
  }

  it('renders only the search button in compact mode', () => {
    const { fixture } = setup(true);
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('button[aria-label="Search Bible"]')).toBeTruthy();
    expect(root.querySelector('form')).toBeNull();
  });

  it('opens the popup from the compact button and keeps the query after closing', () => {
    const { fixture, session } = setup(true);
    const jump = vi.fn();
    fixture.componentInstance.jumpTo.subscribe(jump);
    session.query.set('mercy');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Search Bible"]')!
      .click();
    fixture.detectChanges();

    expect(session.popupOpen()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-bible-search-sheet'))
      .toBeTruthy();

    fixture.componentInstance.onJumpTo({ bookNumber: 43, chapter: 3, verse: 16 });
    fixture.detectChanges();

    expect(session.popupOpen()).toBe(false);
    expect(session.query()).toBe('mercy');
    expect(jump).toHaveBeenCalledWith({ bookNumber: 43, chapter: 3, verse: 16 });

    fixture.componentInstance.openSearch();
    fixture.componentInstance.closeSearch();
    expect(session.popupOpen()).toBe(false);
  });

  it('renders the shared search input on wider layouts and opens with its submitted query', () => {
    const { fixture, session } = setup(false);
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('app-search-input')).toBeTruthy();
    expect(root.querySelector('button[aria-label="Search Bible"]')).toBeNull();

    fixture.componentInstance.openSearch('  grace  ');
    fixture.detectChanges();

    expect(session.query()).toBe('grace');
    expect(session.popupOpen()).toBe(true);
    expect(root.querySelector('app-bible-search-sheet')).toBeTruthy();
  });
});

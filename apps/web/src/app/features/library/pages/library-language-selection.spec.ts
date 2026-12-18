import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ArticlesService } from '../../articles/services/articles.service';
import { BooksService } from '../../books/services/books.service';
import { SongsService } from '../../songs/services/songs.service';
import { LibraryHubComponent } from './library-hub.component';

describe('Library language selection', () => {
  it('exposes one active language in a filter group, not a tablist', () => {
    TestBed.configureTestingModule({
      imports: [LibraryHubComponent],
      providers: [
        provideRouter([]),
        { provide: BooksService, useValue: {
          loading: signal(true), catalog: signal([]), progressMap: signal({}),
          loadCatalog: () => Promise.resolve(),
        } },
        { provide: SongsService, useValue: {
          loading: signal(false), songs: signal([]), loadCatalog: () => Promise.resolve(),
        } },
        { provide: ArticlesService, useValue: {
          loading: signal(false), entries: signal([]), loadIndex: () => Promise.resolve(),
        } },
      ],
    });

    const fixture = TestBed.createComponent(LibraryHubComponent);
    // Keep the catalogs out of this selection test.
    vi.spyOn(fixture.componentInstance, 'availableLanguages').mockReturnValue(['en', 'ta']);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const group = root.querySelector('[role="group"][aria-label="Library languages"]')!;
    expect(root.querySelector('.lang-strip[role="tablist"]')).toBeNull();
    const buttons = Array.from(group.querySelectorAll('button'));
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);

    buttons[2].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedLang()).toBe('ta');
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });
});

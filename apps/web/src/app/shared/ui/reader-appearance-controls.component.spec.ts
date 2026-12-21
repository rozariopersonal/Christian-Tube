import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ReaderAppearanceService } from '../../core/services/reader-appearance.service';
import { BibleAppearanceSheetComponent } from '../../features/bible/components/bible-appearance-sheet.component';
import { BookAppearanceSheetComponent } from '../../features/books/components/book-appearance-sheet.component';

describe('Reader appearance sheets', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => localStorage.clear());

  for (const [reader, sheet] of [
    ['book', BookAppearanceSheetComponent],
    ['bible', BibleAppearanceSheetComponent],
  ] as const) {
    it(`applies and persists appearance changes through the ${reader} sheet`, async () => {
      localStorage.setItem('theme_mode', 'light');
      const fixture = TestBed.createComponent<
        BookAppearanceSheetComponent | BibleAppearanceSheetComponent
      >(sheet);
      fixture.detectChanges();
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const button = (name: string) =>
        Array.from(host.querySelectorAll('button')).find(
          (item) =>
            item.textContent?.trim().replace(/\s+/g, ' ') === name ||
            item.getAttribute('aria-label') === name,
        )!;
      const appearance = TestBed.inject(ReaderAppearanceService);

      button('Sepia').click();
      button('Increase line spacing').click();
      button('Increase letter spacing').click();
      const size = host.querySelector<HTMLInputElement>('input[aria-label="Font size"]')!;
      size.value = '24';
      size.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(appearance.paperTheme()).toBe('sepia');
      expect(button('Sepia').getAttribute('aria-pressed')).toBe('true');
      expect(host.querySelector('.paper-grid')?.getAttribute('role')).toBe('group');
      button('Bold').click();
      fixture.detectChanges();
      expect(button('Bold').getAttribute('aria-pressed')).toBe('true');
      expect(localStorage.getItem('reader_font_size')).toBe('24');
      expect(localStorage.getItem('reader_line_height')).toBe('1.7');
      expect(localStorage.getItem('reader_letter_spacing')).toBe('0.01');

      if (reader === 'book') {
        button('Justify').click();
        button('Narrow').click();
        expect(button('Paragraph Flow')).toBeUndefined();
        expect(appearance.bookAlign()).toBe('justify');
        expect(appearance.bookMargin()).toBe('narrow');
      } else {
        button('Paragraph Flow').click();
        expect(button('Narrow')).toBeUndefined();
        expect(appearance.bibleLayout()).toBe('paragraph');
      }

      host.querySelector<HTMLButtonElement>('.browse-link-btn')!.click();
      fixture.detectChanges();
      expect(host.querySelector('.font-browser')).not.toBeNull();
      expect(host.querySelector('input[aria-label="Font size"]')).toBeNull();
      const search = host.querySelector<HTMLInputElement>('input[aria-label="Search fonts"]')!;
      search.value = 'no-such-font-xyz';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(host.querySelector('.empty-state')?.getAttribute('role')).toBe('status');
      button('Back to appearance settings').click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(host.querySelector<HTMLInputElement>('input[aria-label="Font size"]')?.value).toBe(
        '24',
      );

      let closed = false;
      fixture.componentInstance.closed.subscribe(() => {
        closed = true;
      });
      button('Close').click();
      expect(closed).toBe(true);
    });
  }
});

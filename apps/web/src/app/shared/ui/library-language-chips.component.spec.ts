import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LibraryPageLanguages } from '../../core/services/library-page-languages';
import { LibraryLanguageChipsComponent } from './library-language-chips.component';

@Component({
  standalone: true,
  imports: [LibraryLanguageChipsComponent],
  template: `
    <app-library-language-chips [languages]="languages" [hasLeading]="showLeading()">
      @if (showLeading()) {
        <button chip-leading type="button" class="leading-btn">Favourites</button>
      }
    </app-library-language-chips>
  `,
})
class HostComponent {
  readonly global = signal<string[]>(['All']);
  readonly offered = signal<string[]>(['en', 'ta', 'hi']);
  readonly languages = new LibraryPageLanguages(this.global, this.offered);
  readonly showLeading = signal(false);
}

describe('LibraryLanguageChipsComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders native script names with no All chip, dropdown, or counts and starts unselected', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('ca-chip.lang-chip button.chip-main'));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['English', 'हिन्दी', 'தமிழ்']);
    expect(buttons.every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(root.textContent).not.toContain('All');
    expect(root.querySelector('app-language-dropdown')).toBeNull();
  });

  it('toggles active state and aria-pressed on click', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    const chips = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('ca-chip.lang-chip .ca-chip'),
    );
    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('ca-chip.lang-chip button.chip-main'),
    );
    buttons[2].click();
    fixture.detectChanges();

    expect(chips[2].classList.contains('is-selected')).toBe(true);
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.componentInstance.languages.effective()).toEqual(['ta']);
  });

  it('hides row when choices are empty and no leading chip is projected, shows when leading is projected', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.offered.set([]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.lang-chips-row')).toBeNull();

    fixture.componentInstance.showLeading.set(true);
    fixture.detectChanges();

    expect(root.querySelector('.lang-chips-row')).not.toBeNull();
    expect(root.querySelector('.leading-btn')?.textContent?.trim()).toBe('Favourites');
  });
});

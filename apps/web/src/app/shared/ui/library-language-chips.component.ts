import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LibraryPageLanguages } from '../../core/services/library-page-languages';
import { languageMetaFromCode } from './language-meta';

@Component({
  selector: 'app-library-language-chips',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (languages().choices().length > 0 || hasLeading()) {
      <div class="lang-chips-row" role="group" aria-label="Filter by language">
        <ng-content select="[chip-leading]" />
        @for (code of languages().choices(); track code) {
          <button
            type="button"
            class="pill-chip lang-chip"
            [class.active]="languages().localSelection().has(code)"
            [attr.aria-pressed]="languages().localSelection().has(code)"
            (click)="languages().toggle(code)"
          >
            {{ nativeName(code) }}
          </button>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        max-width: 100%;
      }

      .lang-chips-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 16px;
        overflow-x: auto;
        scrollbar-width: none;
        min-width: 0;
        max-width: 100%;
      }

      .lang-chips-row::-webkit-scrollbar {
        display: none;
      }

      .lang-chip {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        flex-shrink: 0;
        min-height: var(--control-sm, 32px);
        padding: 0 var(--space-3, 12px);
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 500;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .lang-chip.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .lang-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .lang-chip:hover:not(.active) {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }
      }

      @media (pointer: coarse) {
        .lang-chip {
          min-height: var(--touch-desktop, 40px);
        }
      }
    `,
  ],
})
export class LibraryLanguageChipsComponent {
  readonly languages = input.required<LibraryPageLanguages>();
  readonly hasLeading = input<boolean>(false);

  nativeName(code: string): string {
    return languageMetaFromCode(code).nativeName || languageMetaFromCode(code).englishName;
  }
}

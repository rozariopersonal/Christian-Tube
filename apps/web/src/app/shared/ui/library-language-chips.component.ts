import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LibraryPageLanguages } from '../../core/services/library-page-languages';
import { languageMetaFromCode } from './language-meta';
import { CaChipComponent } from './primitives/ca-chip.component';

@Component({
  selector: 'app-library-language-chips',
  standalone: true,
  imports: [CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (languages().choices().length > 0 || hasLeading()) {
      <div class="lang-chips-row" role="group" aria-label="Filter by language">
        <ng-content select="[chip-leading]" />
        @for (code of languages().choices(); track code) {
          <ca-chip
            variant="choice"
            class="lang-chip"
            [label]="nativeName(code)"
            [selected]="languages().localSelection().has(code)"
            (clicked)="languages().toggle(code)"
          />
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
        flex-shrink: 0;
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

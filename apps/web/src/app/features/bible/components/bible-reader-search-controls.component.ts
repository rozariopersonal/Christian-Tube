import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { BibleBook } from '../models/bible.model';
import { BibleSearchSession } from '../services/bible-search-session.service';
import { BibleSearchHit, BibleSearchSheetComponent } from './bible-search-sheet.component';

@Component({
  selector: 'app-bible-reader-search-controls',
  standalone: true,
  imports: [FormsModule, BibleSearchSheetComponent],
  templateUrl: './bible-reader-search-controls.component.html',
  styles: `
    :host {
      display: block;
      flex: 1;
      min-width: 0;
      max-width: 580px;
    }

    .reader-search-form {
      display: flex;
      align-items: center;
      height: var(--control-md);
      width: 100%;
    }

    .search-input-wrap {
      flex: 1;
      height: 100%;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: 0 var(--space-3);
      background-color: var(--bg);
      border: var(--border-hairline) solid var(--surface-border);
      border-right: none;
      border-radius: var(--radius-pill) 0 0 var(--radius-pill);
      transition:
        background-color var(--dur-normal) var(--ease-standard),
        border-color var(--dur-fast) var(--ease-standard);
    }

    .search-input-wrap:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }

    .search-leading {
      font-size: 18px;
      color: var(--on-surface-muted);
      flex-shrink: 0;
    }

    .search-input {
      flex: 1;
      min-width: 0;
      border: none;
      outline: none;
      background: transparent;
      color: var(--on-surface);
      font-size: var(--text-body-md);
    }

    .search-input::-webkit-search-cancel-button {
      appearance: none;
    }

    .search-input::placeholder {
      color: var(--on-surface-muted);
    }

    .clear-btn {
      width: 24px;
      height: 24px;
      border-radius: var(--radius-pill);
      display: grid;
      place-items: center;
      color: var(--on-surface-muted);
      flex-shrink: 0;
      transition:
        background-color var(--dur-fast) var(--ease-standard),
        color var(--dur-fast) var(--ease-standard);
    }

    @media (hover: hover) {
      .clear-btn:hover {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }
    }

    .clear-btn .material-symbols-rounded {
      font-size: var(--icon-sm);
    }

    .search-submit-btn {
      height: 100%;
      width: 56px;
      display: grid;
      place-items: center;
      background-color: var(--surface-variant);
      border: var(--border-hairline) solid var(--surface-border);
      border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
      color: var(--on-surface);
      flex-shrink: 0;
      transition:
        background-color var(--dur-fast) var(--ease-standard),
        border-color var(--dur-fast) var(--ease-standard);
    }

    @media (hover: hover) {
      .search-submit-btn:hover {
        background-color: var(--surface-hover);
      }
    }

    .search-submit-btn:active {
      background-color: var(--surface-border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BibleReaderSearchControlsComponent {
  private readonly session = inject(BibleSearchSession);

  readonly version = input.required<string>();
  readonly currentBook = input.required<BibleBook>();
  readonly buttonOnly = input(false);
  readonly jumpTo = output<Pick<BibleSearchHit, 'bookNumber' | 'chapter' | 'verse'>>();

  readonly query = this.session.query;
  readonly popupOpen = this.session.popupOpen;

  openSearch(query?: string): void {
    this.session.open(query);
  }

  closeSearch(): void {
    this.session.close();
  }

  onJumpTo(target: Pick<BibleSearchHit, 'bookNumber' | 'chapter' | 'verse'>): void {
    this.session.close();
    this.jumpTo.emit(target);
  }
}

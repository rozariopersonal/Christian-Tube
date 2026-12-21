import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-search-input',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="search-input-box">
      @if (!submitButton()) {
        <span class="material-symbols-rounded search-ico" aria-hidden="true">search</span>
      }
      <input
        #searchField
        type="search"
        [attr.enterkeyhint]="submitButton() ? 'search' : null"
        [attr.aria-label]="label() || placeholder()"
        [placeholder]="placeholder()"
        [ngModel]="value()"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="valueChange.emit($event)"
      />
      @if (value()) {
        <button
          type="button"
          class="clear-btn"
          aria-label="Clear search"
          (click)="clear(searchField)"
        >
          <span class="material-symbols-rounded" aria-hidden="true">close</span>
        </button>
      }
      @if (submitButton()) {
        <button type="submit" class="inline-submit">Search</button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }

      .search-input-box {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: var(--search-control-height, 44px);
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .inline-submit {
        flex: none;
        min-block-size: 44px;
        padding-inline: 12px;
        border-radius: var(--radius-pill);
        color: var(--accent);
        font-weight: 700;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .inline-submit:hover {
        background-color: var(--accent-soft);
      }

      .inline-submit:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .search-input-box:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }

      .search-ico {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      input {
        flex: 1;
        min-width: 0;
        min-height: 42px;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--search-input-font-size, 13px);
        line-height: normal;
      }

      input::-webkit-search-cancel-button {
        appearance: none;
      }

      input::placeholder {
        color: var(--on-surface-muted);
      }

      .clear-btn {
        width: var(--search-input-clear-target, var(--touch-desktop, 40px));
        height: var(--search-input-clear-target, var(--touch-desktop, 40px));
        border-radius: 999px;
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (pointer: coarse) {
        .clear-btn {
          width: var(--search-input-clear-target, var(--touch-min, 48px));
          height: var(--search-input-clear-target, var(--touch-min, 48px));
        }
      }

      .clear-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .clear-btn:hover {
        background-color: var(--surface);
        color: var(--on-surface);
      }

      .clear-btn .material-symbols-rounded {
        font-size: 15px;
      }
    `,
  ],
})
export class SearchInputComponent {
  readonly value = input<string>('');
  readonly placeholder = input<string>('Search...');
  readonly label = input<string>('');
  readonly submitButton = input(false);
  readonly valueChange = output<string>();
  readonly cleared = output<void>();
  clear(field: HTMLInputElement): void {
    this.valueChange.emit('');
    this.cleared.emit();
    field.focus();
  }
}

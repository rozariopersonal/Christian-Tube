import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-search-input',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="search-input-box" [class.is-disabled]="disabled()">
      @if (!submitButton() && !inlineSubmitIcon()) {
        <span class="material-symbols-rounded search-ico" aria-hidden="true">search</span>
      }
      <input
        #searchField
        type="search"
        [disabled]="disabled()"
        [attr.enterkeyhint]="submitButton() || inlineSubmitIcon() ? 'search' : null"
        [attr.aria-label]="label() || placeholder()"
        [placeholder]="placeholder()"
        [ngModel]="value()"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="valueChange.emit($event)"
        (keydown.escape)="onEscape(searchField)"
      />
      @if (value() && !disabled()) {
        <button
          type="button"
          class="clear-btn"
          aria-label="Clear search"
          (click)="clear(searchField)"
        >
          <span class="material-symbols-rounded" aria-hidden="true">close</span>
        </button>
      }
      @if (inlineSubmitIcon()) {
        <button
          type="submit"
          class="inline-submit inline-submit-icon"
          aria-label="Search"
          [disabled]="disabled()"
        >
          <span class="material-symbols-rounded" aria-hidden="true">search</span>
        </button>
      } @else if (submitButton()) {
        <button type="submit" class="inline-submit" [disabled]="disabled()">Search</button>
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
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .search-input-box:hover:not(:focus-within):not(.is-disabled) {
          border-color: var(--surface-border-strong);
        }
      }

      .search-input-box.is-disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .inline-submit {
        flex: none;
        min-block-size: 44px;
        padding-inline: 12px;
        border-radius: var(--radius-pill);
        color: var(--accent-text);
        font-weight: 700;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .inline-submit:hover:not(:disabled) {
          background-color: var(--accent-soft);
        }
      }

      .inline-submit:disabled {
        cursor: not-allowed;
      }

      .inline-submit-icon {
        display: grid;
        place-items: center;
        min-inline-size: 44px;
        min-block-size: 44px;
        padding-inline: 0;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .inline-submit-icon:hover:not(:disabled) {
          background-color: var(--surface);
          color: var(--on-surface);
        }
      }

      @media (pointer: coarse) {
        .inline-submit-icon {
          min-inline-size: var(--touch-min, 48px);
          min-block-size: var(--touch-min, 48px);
        }
      }

      .inline-submit-icon .material-symbols-rounded {
        font-size: 20px;
      }

      .inline-submit:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .search-input-box:focus-within {
        background-color: var(--surface);
        border-color: var(--accent);
        box-shadow: inset 0 0 0 1px var(--accent);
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
        border-radius: var(--radius-pill);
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

      @media (hover: hover) {
        .clear-btn:hover {
          background-color: var(--surface);
          color: var(--on-surface);
        }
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
  readonly inlineSubmitIcon = input(false);
  readonly disabled = input(false);
  readonly valueChange = output<string>();
  readonly cleared = output<void>();
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>('searchField');

  focus(): void {
    this.searchField()?.nativeElement.focus({ preventScroll: true });
  }

  onEscape(field: HTMLInputElement): void {
    if (this.disabled() || !this.value()) return;
    this.clear(field);
  }

  clear(field: HTMLInputElement): void {
    if (this.disabled()) return;
    this.valueChange.emit('');
    this.cleared.emit();
    field.focus();
  }
}

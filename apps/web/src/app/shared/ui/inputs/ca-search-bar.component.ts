import { ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

let nextSearchId = 0;

export interface CaSearchSuggestion {
  id: string;
  label: string;
  subtitle?: string;
  icon?: string;
}

@Component({
  selector: 'ca-search-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-search-wrap"
      [class.variant-topbar]="variant() === 'topbar'"
      [class.is-disabled]="disabled()"
    >
      <div class="search-box">
        @if (!submitButton() && !inlineSubmitIcon()) {
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
        }
        <input
          #searchEl
          type="search"
          class="search-input"
          role="combobox"
          [disabled]="disabled()"
          [attr.enterkeyhint]="submitButton() || inlineSubmitIcon() ? 'search' : null"
          [attr.aria-label]="ariaLabel() || label() || placeholder()"
          aria-autocomplete="list"
          [attr.aria-expanded]="!disabled() && open() && suggestions().length > 0"
          [attr.aria-controls]="!disabled() && open() && suggestions().length > 0 ? listboxId : null"
          [attr.aria-activedescendant]="!disabled() && open() && activeIndex() >= 0 && suggestions().length > 0 ? optionId(activeIndex()) : null"
          [placeholder]="placeholder()"
          [value]="value()"
          (focus)="onFocus()"
          (blur)="onBlur()"
          (input)="onInput($event)"
          (keydown.enter)="onEnter()"
          (keydown.escape)="onEscape()"
          (keydown.arrowdown)="moveActive(1, $event)"
          (keydown.arrowup)="moveActive(-1, $event)"
        />
        @if (loading()) {
          <span class="search-spinner" aria-hidden="true"></span>
        } @else if (value() && !disabled()) {
          <button type="button" class="clear-btn" aria-label="Clear search" (click)="clear(searchEl)">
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

      @if (!disabled() && open() && suggestions().length > 0) {
        <div class="suggestions-dropdown" role="listbox" [id]="listboxId">
          @for (item of suggestions(); track item.id; let i = $index) {
            <button
              type="button"
              role="option"
              class="suggestion-item"
              [id]="optionId(i)"
              [class.is-active]="activeIndex() === i"
              [attr.aria-selected]="activeIndex() === i"
              (mousedown)="selectSuggestion(item, $event)"
            >
              <span class="material-symbols-rounded item-icon" aria-hidden="true">
                {{ item.icon || 'search' }}
              </span>
              <span class="item-text">
                <span class="item-label">{{ item.label }}</span>
                @if (item.subtitle) {
                  <span class="item-sub">{{ item.subtitle }}</span>
                }
              </span>
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .ca-search-wrap {
        position: relative;
        width: 100%;
        min-width: 0;
      }

      .variant-topbar {
        max-width: 580px;
      }

      .search-box {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        height: 44px;
        padding-inline: 14px var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .variant-topbar .search-box {
        height: 40px;
      }

      @media (hover: hover) {
        .ca-search-wrap:not(.is-disabled) .search-box:hover:not(:focus-within) {
          border-color: var(--surface-border-strong);
        }
      }

      .is-disabled .search-box {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .search-input:disabled {
        cursor: not-allowed;
      }

      .search-box:focus-within {
        background-color: var(--surface);
        border-color: var(--accent-text);
        box-shadow: inset 0 0 0 1px var(--accent-text);
      }

      .inline-submit {
        flex: none;
        min-block-size: 36px;
        padding-inline: var(--space-3);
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
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .inline-submit-icon {
        display: grid;
        place-items: center;
        min-inline-size: 36px;
        min-block-size: 36px;
        padding-inline: 0;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .inline-submit-icon:hover:not(:disabled) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .inline-submit:focus-visible {
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: 2px;
      }

      .search-icon {
        font-size: 20px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        outline: none;
        font-size: var(--text-body-md);
        color: var(--on-surface);
      }

      .search-input::placeholder {
        color: var(--on-surface-muted);
      }

      .search-input::-webkit-search-cancel-button {
        display: none;
      }

      .clear-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 50%;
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
      .clear-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }
      .clear-btn .material-symbols-rounded {
        font-size: 18px;
      }

      @media (pointer: coarse) {
        .search-box {
          min-height: var(--touch-min);
        }

        .clear-btn {
          width: var(--touch-desktop);
          height: var(--touch-desktop);
        }
      }

      .search-spinner {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        border: 2px solid var(--surface-border);
        border-top-color: var(--accent);
        animation: caSpinSearch 650ms linear infinite;
      }

      @keyframes caSpinSearch {
        to {
          transform: rotate(360deg);
        }
      }

      .suggestions-dropdown {
        position: absolute;
        inset-block-start: calc(100% + 8px);
        inset-inline: 0;
        z-index: var(--z-popover);
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-2);
        max-height: 360px;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 6px;
      }

      .suggestion-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .suggestion-item.is-active {
        background-color: var(--surface-hover);
      }

      @media (hover: hover) {
        .suggestion-item:hover {
          background-color: var(--surface-hover);
        }
      }

      .suggestion-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .item-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .item-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .item-label {
        font-size: var(--text-body-md);
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .item-sub {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    `,
  ],
})
export class CaSearchBarComponent {
  protected readonly listboxId = `ca-search-listbox-${++nextSearchId}`;

  readonly variant = input<'topbar' | 'inline'>('inline');
  readonly placeholder = input('Search...');
  readonly label = input('');
  readonly ariaLabel = input<string | undefined>(undefined);
  readonly submitButton = input(false);
  readonly inlineSubmitIcon = input(false);
  readonly value = input('');
  readonly suggestions = input<readonly CaSearchSuggestion[]>([]);
  readonly loading = input(false);
  readonly disabled = input(false);
  private readonly searchEl = viewChild<ElementRef<HTMLInputElement>>('searchEl');

  focus(): void {
    this.searchEl()?.nativeElement.focus({ preventScroll: true });
  }

  readonly valueChange = output<string>();
  readonly submitted = output<string>();
  readonly suggestionSelected = output<CaSearchSuggestion>();
  readonly cleared = output<void>();

  protected readonly open = signal(false);
  protected readonly activeIndex = signal(-1);

  protected optionId(index: number): string {
    return `${this.listboxId}-opt-${index}`;
  }

  protected onFocus(): void {
    if (this.disabled()) return;
    this.open.set(true);
  }

  protected onInput(event: Event): void {
    if (this.disabled()) return;
    const val = (event.target as HTMLInputElement).value;
    this.open.set(true);
    this.activeIndex.set(-1);
    this.valueChange.emit(val);
  }

  protected moveActive(delta: number, event: Event): void {
    if (this.disabled()) return;
    const list = this.suggestions();
    if (!list.length) return;
    event.preventDefault();
    this.open.set(true);
    const next = (this.activeIndex() + delta + list.length) % list.length;
    this.activeIndex.set(next);
  }

  protected onEnter(): void {
    if (this.disabled()) return;
    const list = this.suggestions();
    const idx = this.activeIndex();
    if (this.open() && idx >= 0 && idx < list.length) {
      this.suggestionSelected.emit(list[idx]);
      this.open.set(false);
      return;
    }
    this.open.set(false);
    this.submitted.emit(this.value());
  }

  protected onEscape(): void {
    if (this.disabled()) return;
    if (this.open() && this.suggestions().length > 0) {
      this.open.set(false);
    } else if (this.value()) {
      this.clear();
    }
  }

  protected selectSuggestion(item: CaSearchSuggestion, event: MouseEvent): void {
    event.preventDefault();
    if (this.disabled()) return;
    this.suggestionSelected.emit(item);
    this.open.set(false);
  }

  protected clear(field?: HTMLInputElement): void {
    if (this.disabled()) return;
    this.valueChange.emit('');
    this.cleared.emit();
    this.activeIndex.set(-1);
    (field ?? this.searchEl()?.nativeElement)?.focus();
  }

  protected onBlur(): void {
    setTimeout(() => this.open.set(false), 120);
  }
}

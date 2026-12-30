import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, computed, input, output, signal } from '@angular/core';

let nextSelectId = 0;

export interface CaSelectOption<T = string> {
  value: T;
  label: string;
  subtitle?: string;
  icon?: string;
  disabled?: boolean;
}

@Component({
  selector: 'ca-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-select-wrap" [class.has-error]="!!errorText()">
      @if (label()) {
        <span class="select-label" [id]="labelId">{{ label() }}</span>
      }

      <button
        #triggerBtn
        type="button"
        class="select-trigger"
        [class.is-open]="open()"
        [disabled]="disabled()"
        role="combobox"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? menuId : null"
        [attr.aria-labelledby]="label() ? labelId : null"
        [attr.aria-invalid]="errorText() ? 'true' : null"
        [attr.aria-describedby]="errorText() ? errorId : null"
        (click)="toggle()"
        (keydown)="onTriggerKeydown($event)"
      >
        <span class="trigger-text" [class.is-placeholder]="!selectedOption()">
          {{ selectedOption()?.label ?? placeholder() }}
        </span>
        <span class="material-symbols-rounded chevron" [class.rotated]="open()" aria-hidden="true">
          expand_more
        </span>
      </button>

      @if (open()) {
        <div class="select-backdrop" (click)="open.set(false)"></div>
        <div class="select-menu" role="listbox" [id]="menuId" (keydown)="onMenuKeydown($event)">
          @for (opt of options(); track opt.value) {
            <button
              type="button"
              role="option"
              class="select-option"
              [class.is-selected]="opt.value === value()"
              [disabled]="opt.disabled"
              [attr.aria-selected]="opt.value === value()"
              (click)="pick(opt)"
            >
              @if (opt.icon) {
                <span class="material-symbols-rounded opt-icon" aria-hidden="true">{{ opt.icon }}</span>
              }
              <span class="opt-text">
                <span class="opt-label">{{ opt.label }}</span>
                @if (opt.subtitle) {
                  <span class="opt-sub">{{ opt.subtitle }}</span>
                }
              </span>
              @if (opt.value === value()) {
                <span class="material-symbols-rounded opt-check" aria-hidden="true">check</span>
              }
            </button>
          }
        </div>
      }

      @if (errorText()) {
        <span class="select-error" [id]="errorId" role="alert">{{ errorText() }}</span>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-select-wrap {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .select-label {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface);
      }

      .select-trigger {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        min-width: 0;
        min-height: var(--control-md);
        padding: 0 var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border-strong);
        color: var(--on-surface);
        text-align: start;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .select-trigger:hover:not(:disabled):not(.is-open) {
          border-color: var(--on-surface);
        }
      }

      .select-trigger.is-open {
        background-color: var(--surface);
        border-color: var(--accent-text);
        box-shadow: inset 0 0 0 1px var(--accent-text);
      }

      .has-error .select-trigger {
        border-color: var(--error);
        box-shadow: inset 0 0 0 1px var(--error);
      }

      .select-trigger:focus-visible {
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: 2px;
      }

      .select-trigger:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .trigger-text {
        min-width: 0;
        font-size: var(--text-body-md);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .trigger-text.is-placeholder {
        color: var(--on-surface-muted);
      }

      .chevron {
        font-size: 20px;
        color: var(--on-surface-muted);
        transition: transform var(--dur-fast) var(--ease-standard);
      }
      .chevron.rotated {
        transform: rotate(180deg);
      }

      .select-backdrop {
        position: fixed;
        inset: 0;
        z-index: calc(var(--z-popover) - 1);
      }

      .select-menu {
        position: absolute;
        inset-block-start: calc(100% + 6px);
        inset-inline-start: 0;
        min-width: 100%;
        width: max-content;
        max-width: min(320px, calc(100vw - 24px));
        z-index: var(--z-popover);
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-2);
        padding: 6px;
        max-height: 280px;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .select-option {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .select-option:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .select-option.is-selected {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .select-option:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .select-option:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      @media (pointer: coarse) {
        .select-trigger,
        .select-option {
          min-height: var(--touch-min);
        }
      }

      .opt-icon {
        font-size: 18px;
        flex-shrink: 0;
      }

      .opt-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .opt-label {
        font-size: var(--text-body-md);
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .opt-sub {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .opt-check {
        font-size: 18px;
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .select-error {
        font-size: var(--text-body-sm);
        color: var(--error);
      }
    `,
  ],
})
export class CaSelectComponent<T = string> {
  private readonly uid = ++nextSelectId;
  protected readonly labelId = `ca-select-label-${this.uid}`;
  protected readonly menuId = `ca-select-menu-${this.uid}`;
  protected readonly errorId = `ca-select-error-${this.uid}`;

  readonly label = input<string | undefined>(undefined);
  readonly placeholder = input('Select an option');
  readonly options = input<readonly CaSelectOption<T>[]>([]);
  readonly value = input<T | undefined>(undefined);
  readonly errorText = input<string | undefined>(undefined);
  readonly disabled = input(false);

  readonly valueChange = output<T>();

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;

  protected readonly open = signal(false);

  protected readonly selectedOption = computed(() =>
    this.options().find((o) => o.value === this.value()),
  );

  protected toggle(): void {
    if (this.disabled()) return;
    this.open.set(!this.open());
  }

  protected closeMenu(): void {
    this.open.set(false);
    this.triggerBtn?.nativeElement.focus();
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      this.closeMenu();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.open()) {
        this.open.set(true);
      }
      queueMicrotask(() => {
        const host = this.triggerBtn?.nativeElement.closest('.ca-select-wrap');
        const options = Array.from(
          host?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [],
        );
        if (!options.length) return;
        const selected = options.find((el) => el.getAttribute('aria-selected') === 'true');
        (selected ?? options[event.key === 'ArrowUp' ? options.length - 1 : 0]).focus();
      });
    }
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    const menu = event.currentTarget as HTMLElement;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    const options = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)'));
    if (!options.length) return;
    const current = options.indexOf(event.target as HTMLButtonElement);
    let next = -1;
    if (event.key === 'ArrowDown') {
      next = (current + 1) % options.length;
    } else if (event.key === 'ArrowUp') {
      next = (current - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = options.length - 1;
    }
    if (next >= 0) {
      event.preventDefault();
      options[next].focus();
    }
  }

  protected pick(opt: CaSelectOption<T>): void {
    if (opt.disabled) return;
    this.valueChange.emit(opt.value);
    this.closeMenu();
  }
}

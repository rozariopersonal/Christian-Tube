import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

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
        <span class="select-label">{{ label() }}</span>
      }

      <button
        type="button"
        class="select-trigger"
        [class.is-open]="open()"
        [disabled]="disabled()"
        role="combobox"
        [attr.aria-expanded]="open()"
        (click)="toggle()"
        (keydown.escape)="open.set(false)"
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
        <div class="select-menu" role="listbox">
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
        <span class="select-error" role="alert">{{ errorText() }}</span>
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
        min-height: var(--control-md);
        padding: 0 var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        text-align: start;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .select-trigger.is-open {
        background-color: var(--surface);
        border-color: var(--accent);
      }

      .has-error .select-trigger {
        border-color: var(--error);
      }

      .select-trigger:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .trigger-text {
        font-size: var(--text-body-md);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .trigger-text.is-placeholder {
        color: var(--on-surface-disabled);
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
        inset-inline: 0;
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
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .select-option:hover:not(:disabled) {
        background-color: var(--surface-hover);
      }

      .select-option.is-selected {
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .select-option:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .opt-icon {
        font-size: 18px;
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
      }

      .opt-sub {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .opt-check {
        font-size: 18px;
        color: var(--accent);
      }

      .select-error {
        font-size: var(--text-body-sm);
        color: var(--error);
      }
    `,
  ],
})
export class CaSelectComponent<T = string> {
  readonly label = input<string | undefined>(undefined);
  readonly placeholder = input('Select an option');
  readonly options = input<readonly CaSelectOption<T>[]>([]);
  readonly value = input<T | undefined>(undefined);
  readonly errorText = input<string | undefined>(undefined);
  readonly disabled = input(false);

  readonly valueChange = output<T>();

  protected readonly open = signal(false);

  protected readonly selectedOption = computed(() =>
    this.options().find((o) => o.value === this.value()),
  );

  protected toggle(): void {
    if (this.disabled()) return;
    this.open.set(!this.open());
  }

  protected pick(opt: CaSelectOption<T>): void {
    if (opt.disabled) return;
    this.valueChange.emit(opt.value);
    this.open.set(false);
  }
}

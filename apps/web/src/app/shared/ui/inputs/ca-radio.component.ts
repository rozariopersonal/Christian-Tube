import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ca-radio',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="ca-radio-row" [class.is-disabled]="disabled()">
      <input
        type="radio"
        class="sr-only"
        [name]="name()"
        [checked]="checked()"
        [disabled]="disabled()"
        (change)="onSelect()"
      />
      <span class="radio-circle" [class.is-checked]="checked()" aria-hidden="true">
        @if (checked()) {
          <span class="radio-dot"></span>
        }
      </span>
      @if (label() || description()) {
        <span class="radio-copy">
          @if (label()) {
            <span class="radio-label">{{ label() }}</span>
          }
          @if (description()) {
            <span class="radio-desc">{{ description() }}</span>
          }
        </span>
      }
    </label>
  `,
  styles: [
    `
      :host {
        display: inline-block;
        max-width: 100%;
      }

      .ca-radio-row {
        display: inline-flex;
        align-items: center;
        gap: var(--space-3);
        max-width: 100%;
        cursor: pointer;
        user-select: none;
      }

      @media (pointer: coarse) {
        .ca-radio-row {
          min-height: var(--touch-min);
        }
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .radio-circle {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        border: 2px solid var(--surface-border-strong);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ca-radio-row:hover:not(.is-disabled) .radio-circle {
          box-shadow: 0 0 0 11px var(--state-layer-hover);
        }
        .ca-radio-row:hover:not(.is-disabled) .radio-circle:not(.is-checked) {
          border-color: var(--accent-text);
        }
      }

      .ca-radio-row:has(input:focus-visible) .radio-circle {
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: 2px;
      }

      .radio-circle.is-checked {
        border-color: var(--accent-text);
      }

      .radio-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background-color: var(--accent-text);
      }

      .radio-copy {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .radio-label {
        font-size: var(--text-body-md);
        font-weight: 500;
        color: var(--on-surface);
      }

      .radio-desc {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class CaRadioComponent {
  readonly name = input('ca-radio');
  readonly label = input<string | undefined>(undefined);
  readonly description = input<string | undefined>(undefined);
  readonly checked = input(false);
  readonly disabled = input(false);

  readonly selected = output<void>();

  protected onSelect(): void {
    if (this.disabled()) return;
    this.selected.emit();
  }
}

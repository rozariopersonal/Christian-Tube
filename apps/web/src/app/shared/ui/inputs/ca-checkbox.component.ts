import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ca-checkbox',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="ca-check-row" [class.is-disabled]="disabled()">
      <input
        type="checkbox"
        class="sr-only"
        [checked]="checked()"
        [indeterminate]="indeterminate()"
        [disabled]="disabled()"
        (change)="onChange($event)"
      />
      <span class="check-box" [class.is-active]="checked() || indeterminate()" aria-hidden="true">
        @if (indeterminate()) {
          <span class="material-symbols-rounded check-icon">remove</span>
        } @else if (checked()) {
          <span class="material-symbols-rounded check-icon">check</span>
        }
      </span>
      @if (label() || description()) {
        <span class="check-copy">
          @if (label()) {
            <span class="check-label">{{ label() }}</span>
          }
          @if (description()) {
            <span class="check-desc">{{ description() }}</span>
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

      .ca-check-row {
        display: inline-flex;
        align-items: center;
        gap: var(--space-3);
        max-width: 100%;
        cursor: pointer;
        user-select: none;
      }

      @media (pointer: coarse) {
        .ca-check-row {
          min-height: var(--touch-min);
        }
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .check-box {
        width: 18px;
        height: 18px;
        border-radius: var(--radius-xs);
        border: 2px solid var(--surface-border-strong);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ca-check-row:hover:not(.is-disabled) .check-box {
          box-shadow: 0 0 0 11px var(--state-layer-hover);
        }
        .ca-check-row:hover:not(.is-disabled) .check-box:not(.is-active) {
          border-color: var(--accent-text);
        }
      }

      .ca-check-row:has(input:focus-visible) .check-box {
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: 2px;
      }

      .check-box.is-active {
        background-color: var(--accent-text);
        border-color: var(--accent-text);
        color: var(--on-accent);
      }

      .check-icon {
        font-size: 15px;
      }

      .check-copy {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .check-label {
        font-size: var(--text-body-md);
        font-weight: 500;
        color: var(--on-surface);
      }

      .check-desc {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class CaCheckboxComponent {
  readonly label = input<string | undefined>(undefined);
  readonly description = input<string | undefined>(undefined);
  readonly checked = input(false);
  readonly indeterminate = input(false);
  readonly disabled = input(false);

  readonly changed = output<boolean>();

  protected onChange(event: Event): void {
    if (this.disabled()) return;
    this.changed.emit((event.target as HTMLInputElement).checked);
  }
}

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
      }

      .ca-radio-row {
        display: inline-flex;
        align-items: center;
        gap: var(--space-3);
        cursor: pointer;
        user-select: none;
      }

      .is-disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .radio-circle {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid var(--surface-border-strong);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .ca-radio-row:has(input:focus-visible) .radio-circle {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .radio-circle.is-checked {
        border-color: var(--accent);
      }

      .radio-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background-color: var(--accent);
      }

      .radio-copy {
        display: flex;
        flex-direction: column;
      }

      .radio-label {
        font-size: var(--text-body-md);
        font-weight: 500;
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

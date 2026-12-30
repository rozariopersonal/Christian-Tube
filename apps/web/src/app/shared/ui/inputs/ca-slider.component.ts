import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'ca-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-slider-wrap" [class.is-disabled]="disabled()">
      @if (label() || showValue()) {
        <div class="slider-header">
          <span class="slider-label">{{ label() }}</span>
          @if (showValue()) {
            <span class="slider-value tabular-nums">{{ formattedValue() }}</span>
          }
        </div>
      }

      <div class="slider-row">
        @if (showStepper()) {
          <button
            type="button"
            class="stepper-btn"
            aria-label="Decrease"
            [disabled]="disabled() || value() <= min()"
            (click)="stepBy(-1)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">remove</span>
          </button>
        }

        <input
          type="range"
          class="slider-input"
          [attr.id]="inputId() || null"
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [value]="value()"
          [disabled]="disabled()"
          [attr.aria-label]="ariaLabel() || label() || null"
          [attr.aria-valuetext]="unit() ? formattedValue() : null"
          [style.--pct.%]="percent()"
          (input)="onInput($event)"
          (change)="onCommit($event)"
        />

        @if (showStepper()) {
          <button
            type="button"
            class="stepper-btn"
            aria-label="Increase"
            [disabled]="disabled() || value() >= max()"
            (click)="stepBy(1)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">add</span>
          </button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-slider-wrap {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
      }

      .slider-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .slider-label {
        min-width: 0;
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface);
      }

      .slider-value {
        flex-shrink: 0;
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--accent-text);
      }

      .slider-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
      }

      .stepper-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--on-surface);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }
      @media (hover: hover) {
        .stepper-btn:hover:not(:disabled) {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }
      }
      .stepper-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }
      .stepper-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }
      .stepper-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .slider-input {
        -webkit-appearance: none;
        appearance: none;
        flex: 1;
        min-width: 0;
        height: 32px;
        background: transparent;
        cursor: pointer;
        border-radius: var(--radius-xs);
      }

      .slider-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .slider-input:disabled {
        cursor: not-allowed;
      }

      .slider-input::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background: linear-gradient(
          to right,
          var(--accent-text) 0%,
          var(--accent-text) var(--pct, 0%),
          var(--surface-border) var(--pct, 0%),
          var(--surface-border) 100%
        );
      }

      .slider-input::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 20px;
        height: 20px;
        margin-top: -8px;
        border-radius: 50%;
        background-color: var(--accent-text);
        border: 2px solid var(--surface);
        box-shadow: var(--shadow-1);
      }

      .slider-input::-moz-range-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background: linear-gradient(
          to right,
          var(--accent-text) 0%,
          var(--accent-text) var(--pct, 0%),
          var(--surface-border) var(--pct, 0%),
          var(--surface-border) 100%
        );
      }

      .slider-input::-moz-range-thumb {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background-color: var(--accent-text);
        border: 2px solid var(--surface);
        box-shadow: var(--shadow-1);
      }

      @media (pointer: coarse) {
        .stepper-btn {
          width: var(--touch-desktop);
          height: var(--touch-desktop);
        }

        .slider-input {
          height: var(--touch-desktop);
        }
      }
    `,
  ],
})
export class CaSliderComponent {
  readonly label = input<string | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly value = input(50);
  readonly unit = input('');
  readonly showValue = input(true);
  readonly showStepper = input(false);
  readonly disabled = input(false);
  readonly inputId = input<string | undefined>(undefined);

  readonly valueChange = output<number>();
  readonly changeEnd = output<number>();

  protected readonly percent = computed(() => {
    const range = this.max() - this.min();
    if (range <= 0) return 0;
    return Math.max(0, Math.min(100, ((this.value() - this.min()) / range) * 100));
  });

  protected readonly formattedValue = computed(() => `${this.value()}${this.unit()}`);

  protected onInput(event: Event): void {
    this.valueChange.emit(Number((event.target as HTMLInputElement).value));
  }

  protected onCommit(event: Event): void {
    this.changeEnd.emit(Number((event.target as HTMLInputElement).value));
  }

  protected stepBy(dir: -1 | 1): void {
    const next = Math.max(this.min(), Math.min(this.max(), this.value() + dir * this.step()));
    this.valueChange.emit(next);
    this.changeEnd.emit(next);
  }
}

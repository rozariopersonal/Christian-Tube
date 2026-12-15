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
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [value]="value()"
          [disabled]="disabled()"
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
        opacity: 0.45;
      }

      .slider-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .slider-label {
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .slider-value {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--accent);
      }

      .slider-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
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
      }
      .stepper-btn:hover:not(:disabled) {
        background-color: var(--surface-hover);
      }
      .stepper-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .stepper-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .slider-input {
        -webkit-appearance: none;
        appearance: none;
        flex: 1;
        height: 32px;
        background: transparent;
        cursor: pointer;
      }

      .slider-input::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background: linear-gradient(
          to right,
          var(--accent) 0%,
          var(--accent) var(--pct, 0%),
          var(--surface-border) var(--pct, 0%),
          var(--surface-border) 100%
        );
      }

      .slider-input::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 18px;
        height: 18px;
        margin-top: -7px;
        border-radius: 50%;
        background-color: var(--accent);
        border: 2px solid var(--surface);
        box-shadow: var(--shadow-1);
      }
    `,
  ],
})
export class CaSliderComponent {
  readonly label = input<string | undefined>(undefined);
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly value = input(50);
  readonly unit = input('');
  readonly showValue = input(true);
  readonly showStepper = input(false);
  readonly disabled = input(false);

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

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'ca-progress',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-linear]': "variant() !== 'circular'",
  },
  template: `
    @if (variant() === 'circular') {
      <span
        class="ca-spinner"
        [class]="'ca-spinner size-' + size()"
        role="progressbar"
        [attr.aria-label]="ariaLabel() || 'Loading'"
      ></span>
    } @else {
      <div
        class="ca-linear-track"
        [style.height.px]="thickness()"
        role="progressbar"
        [attr.aria-label]="ariaLabel() || 'Progress'"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-valuenow]="value() !== undefined ? clampedPct() : null"
      >
        <div
          class="ca-linear-fill"
          [class.is-indeterminate]="value() === undefined"
          [style.width.%]="value() !== undefined ? clampedPct() : 40"
        ></div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
      }

      :host(.is-linear) {
        width: 100%;
      }

      .ca-linear-track {
        width: 100%;
        border-radius: var(--radius-pill);
        background-color: var(--surface-border);
        overflow: hidden;
      }

      .ca-linear-fill {
        height: 100%;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        transition: width var(--dur-normal) var(--ease-standard);
      }

      .ca-linear-fill.is-indeterminate {
        animation: caIndeterminate 1.2s ease-in-out infinite;
      }

      @keyframes caIndeterminate {
        0% {
          transform: translateX(-100%);
        }
        100% {
          transform: translateX(260%);
        }
      }

      .ca-spinner {
        display: inline-block;
        border-radius: 50%;
        border-style: solid;
        border-color: var(--surface-border);
        border-top-color: var(--accent);
        animation: caSpinProg 650ms linear infinite;
      }

      .size-sm {
        width: 16px;
        height: 16px;
        border-width: 2px;
      }
      .size-md {
        width: 24px;
        height: 24px;
        border-width: 2.5px;
      }
      .size-lg {
        width: 36px;
        height: 36px;
        border-width: 3px;
      }

      @keyframes caSpinProg {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class CaProgressComponent {
  readonly variant = input<'linear' | 'circular'>('linear');
  readonly value = input<number | undefined>(undefined);
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly thickness = input(4);
  readonly ariaLabel = input<string | undefined>(undefined);

  protected readonly clampedPct = computed(() => {
    const v = this.value() ?? 0;
    const pct = v <= 1 ? v * 100 : v;
    return Math.max(0, Math.min(100, Math.round(pct)));
  });
}

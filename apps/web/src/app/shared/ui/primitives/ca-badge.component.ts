import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type CaBadgeVariant =
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'error'
  | 'live'
  | 'duration';
export type CaBadgeSize = 'sm' | 'md';

@Component({
  selector: 'ca-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="ca-badge tabular-nums" [class]="'ca-badge tabular-nums variant-' + variant() + ' size-' + size()">
      @if (leadingDot() || (variant() === 'live' && !resolvedIcon())) {
        <span class="badge-dot" [class.pulse]="variant() === 'live'" aria-hidden="true"></span>
      }
      @if (resolvedIcon(); as iconName) {
        <span
          class="material-symbols-rounded badge-icon"
          [class.pulse]="variant() === 'live'"
          aria-hidden="true"
        >{{ iconName }}</span>
      }
      <span>{{ label() }}</span>
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      .ca-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
        border-radius: var(--radius-pill);
        pointer-events: none;
      }

      .size-sm {
        min-height: 18px;
        padding: 2px 6px;
        font-size: var(--text-label-sm);
      }

      .size-md {
        min-height: 22px;
        padding: 3px 8px;
        font-size: var(--text-label-md);
      }

      .badge-icon {
        font-size: 13px;
      }

      .badge-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: currentColor;
      }

      .badge-dot.pulse,
      .badge-icon.pulse {
        animation: caLivePulse 1.4s ease-in-out infinite;
      }

      @keyframes caLivePulse {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.35;
        }
      }

      .variant-neutral {
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
      }

      .variant-accent {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .variant-success {
        background-color: var(--success-soft);
        color: var(--success);
      }

      .variant-warning {
        background-color: var(--warning-soft);
        color: var(--warning);
      }

      .variant-error {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .variant-live {
        background-color: var(--error);
        color: var(--on-error);
        border-radius: var(--radius-xs);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .variant-duration {
        background-color: color-mix(in srgb, var(--scrim) 78%, transparent);
        color: var(--on-scrim);
        border-radius: var(--radius-xs);
      }
    `,
  ],
})
export class CaBadgeComponent {
  readonly label = input.required<string>();
  readonly variant = input<CaBadgeVariant>('neutral');
  readonly size = input<CaBadgeSize>('sm');
  readonly leadingDot = input(false);
  readonly icon = input<string | undefined>(undefined);
  readonly resolvedIcon = computed(
    () => this.icon() ?? (this.variant() === 'live' ? 'sensors' : undefined),
  );
}

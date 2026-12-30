import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type CaFabVariant = 'small' | 'regular' | 'extended';
export type CaFabTone = 'accent' | 'surface';

@Component({
  selector: 'ca-fab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="ca-fab"
      [class]="'ca-fab variant-' + variant() + ' tone-' + tone()"
      [class.is-fixed]="fixed()"
      [disabled]="disabled()"
      [attr.aria-label]="tooltip()"
      [attr.title]="tooltip()"
      [attr.aria-disabled]="disabled() ? 'true' : null"
      (click)="onClick($event)"
    >
      <span class="material-symbols-rounded fab-icon" aria-hidden="true">{{ icon() }}</span>
      @if (variant() === 'extended' && label()) {
        <span class="fab-label">{{ label() }}</span>
      }
    </button>
  `,
  styles: [
    `
      .ca-fab {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        box-shadow: var(--shadow-3);
        font-weight: 600;
        transition:
          transform var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ca-fab:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: var(--shadow-4);
        }
      }

      .ca-fab:active:not(:disabled) {
        transform: translateY(0);
      }

      .ca-fab:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
        box-shadow: none;
        transform: none;
      }

      .ca-fab:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .is-fixed {
        position: fixed;
        z-index: var(--z-mini-player);
        inset-inline-end: var(--space-4);
        inset-block-end: calc(var(--bottom-clearance) + var(--space-4));
      }

      @media (min-width: 600px) {
        .is-fixed {
          inset-inline-end: var(--space-6);
          inset-block-end: calc(var(--bottom-clearance) + var(--space-6));
        }
      }

      .variant-small {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-md);
      }
      .variant-small .fab-icon {
        font-size: 20px;
      }

      .variant-regular {
        width: 56px;
        height: 56px;
        border-radius: var(--radius-lg);
      }
      .variant-regular .fab-icon {
        font-size: 24px;
      }

      .variant-extended {
        height: 48px;
        padding-inline-start: var(--space-4);
        padding-inline-end: var(--space-5);
        border-radius: var(--radius-lg);
        font-size: var(--text-label-lg);
      }
      .variant-extended .fab-icon {
        font-size: 20px;
      }

      .tone-accent {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }
      @media (hover: hover) {
        .tone-accent:hover:not(:disabled) {
          background-color: color-mix(in srgb, var(--accent-text) 92%, var(--on-accent));
        }
      }
      .tone-accent:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--accent-text) 88%, var(--on-accent));
      }

      .tone-surface {
        background-color: var(--surface-elevated);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
      }
      @media (hover: hover) {
        .tone-surface:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .tone-surface:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }
    `,
  ],
})
export class CaFabComponent {
  readonly icon = input.required<string>();
  readonly tooltip = input.required<string>();
  readonly label = input<string | undefined>(undefined);
  readonly variant = input<CaFabVariant>('regular');
  readonly tone = input<CaFabTone>('accent');
  readonly fixed = input(false);
  readonly disabled = input(false);

  readonly clicked = output<MouseEvent>();

  protected onClick(event: MouseEvent): void {
    if (this.disabled()) return;
    this.clicked.emit(event);
  }
}

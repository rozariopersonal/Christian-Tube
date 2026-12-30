import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type CaButtonVariant = 'filled' | 'tonal' | 'outlined' | 'ghost' | 'danger';
export type CaButtonSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'ca-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      [type]="type()"
      class="ca-btn"
      [class]="'ca-btn variant-' + variant() + ' size-' + size()"
      [class.pill]="pill()"
      [class.full-width]="fullWidth()"
      [class.is-loading]="loading()"
      [disabled]="disabled() || loading()"
      [attr.aria-label]="ariaLabel() || null"
      [attr.aria-busy]="loading() ? 'true' : null"
      [attr.aria-disabled]="disabled() || loading() ? 'true' : null"
      (click)="onClick($event)"
    >
      <span class="ca-btn-content" [class.hidden-content]="loading()">
        @if (leadingIcon()) {
          <span class="material-symbols-rounded btn-icon" aria-hidden="true">{{ leadingIcon() }}</span>
        }
        @if (label()) {
          <span class="btn-label">{{ label() }}</span>
        } @else {
          <span class="btn-label"><ng-content /></span>
        }
        @if (trailingIcon()) {
          <span class="material-symbols-rounded btn-icon" aria-hidden="true">{{ trailingIcon() }}</span>
        }
      </span>
      @if (loading()) {
        <span class="ca-btn-spinner" aria-hidden="true"></span>
      }
    </button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      :host([fullWidth]),
      .full-width {
        width: 100%;
      }

      .ca-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 600;
        white-space: nowrap;
        border: 1px solid transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      .ca-btn-content {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 0;
      }

      .hidden-content {
        visibility: hidden;
      }

      .btn-label {
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Sizes */
      .size-sm {
        min-height: var(--control-sm);
        padding-inline: var(--space-3);
        font-size: var(--text-label-md);
        border-radius: var(--radius-sm);
      }
      .size-sm .ca-btn-content {
        gap: 6px;
      }
      .size-sm .btn-icon {
        font-size: 16px;
      }

      .size-md {
        min-height: var(--control-md);
        padding-inline: var(--space-4);
        font-size: var(--text-label-lg);
        border-radius: var(--radius-md);
      }
      .size-md .ca-btn-content {
        gap: var(--space-2);
      }
      .size-md .btn-icon {
        font-size: 18px;
      }

      .size-lg {
        min-height: var(--control-lg);
        padding-inline: var(--space-5);
        font-size: var(--text-label-lg);
        border-radius: var(--radius-md);
      }
      .size-lg .ca-btn-content {
        gap: var(--space-2);
      }
      .size-lg .btn-icon {
        font-size: 20px;
      }

      .pill {
        border-radius: var(--radius-pill);
      }

      /* Variants */
      @media (pointer: coarse) {
        .ca-btn {
          min-height: var(--touch-min);
          min-width: var(--touch-min);
        }
      }

      .variant-filled {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }
      @media (hover: hover) {
        .variant-filled:hover:not(:disabled) {
          background-color: color-mix(in srgb, var(--accent-text) 92%, var(--on-accent));
        }
      }
      .variant-filled:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--accent-text) 88%, var(--on-accent));
      }

      .variant-tonal {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }
      @media (hover: hover) {
        .variant-tonal:hover:not(:disabled) {
          background-color: color-mix(in srgb, var(--accent) 22%, transparent);
        }
      }
      .variant-tonal:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--accent) 28%, transparent);
      }

      .variant-outlined {
        background-color: transparent;
        border-color: var(--surface-border-strong);
        color: var(--on-surface);
      }
      @media (hover: hover) {
        .variant-outlined:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .variant-outlined:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }

      .variant-ghost {
        background-color: transparent;
        color: var(--on-surface);
      }
      @media (hover: hover) {
        .variant-ghost:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .variant-ghost:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }

      .variant-danger {
        background-color: var(--error);
        color: var(--on-error);
      }
      @media (hover: hover) {
        .variant-danger:hover:not(:disabled) {
          background-color: var(--error-hover);
        }
      }
      .variant-danger:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--error) 78%, var(--on-surface));
      }

      .ca-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .ca-btn:disabled {
        cursor: not-allowed;
      }
      .variant-filled:disabled,
      .variant-danger:disabled {
        background-color: color-mix(in srgb, var(--on-surface) 12%, transparent);
        color: var(--on-surface-disabled);
      }
      .variant-tonal:disabled {
        background-color: var(--surface-variant);
        color: var(--on-surface-disabled);
      }
      .variant-outlined:disabled {
        border-color: var(--surface-border);
        color: var(--on-surface-disabled);
      }
      .variant-ghost:disabled {
        color: var(--on-surface-disabled);
      }

      /* Spinner */
      .ca-btn-spinner {
        position: absolute;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        border: 2px solid color-mix(in srgb, currentColor 28%, transparent);
        border-top-color: currentColor;
        animation: caSpin 650ms linear infinite;
      }

      @keyframes caSpin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class CaButtonComponent {
  readonly variant = input<CaButtonVariant>('filled');
  readonly size = input<CaButtonSize>('md');
  readonly label = input<string | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);
  readonly leadingIcon = input<string | undefined>(undefined);
  readonly trailingIcon = input<string | undefined>(undefined);
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly fullWidth = input(false);
  readonly pill = input(true);
  readonly type = input<'button' | 'submit' | 'reset'>('button');

  readonly clicked = output<MouseEvent>();

  protected onClick(event: MouseEvent): void {
    if (this.disabled() || this.loading()) return;
    this.clicked.emit(event);
  }
}

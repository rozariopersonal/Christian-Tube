import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type CaIconButtonVariant = 'standard' | 'tonal' | 'filled' | 'immersive' | 'danger';
export type CaIconButtonSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'ca-icon-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="ca-icon-btn"
      [class]="'ca-icon-btn variant-' + variant() + ' size-' + size()"
      [class.is-selected]="selected()"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.title]="label()"
      [attr.aria-pressed]="selected() ? 'true' : null"
      (click)="onClick($event)"
    >
      <span
        class="material-symbols-rounded icon-glyph"
        [class.filled]="filledIcon() || selected()"
        aria-hidden="true"
      >
        {{ icon() }}
      </span>
      @if (badgeCount() !== undefined && badgeCount()! > 0) {
        <span class="badge-count tabular-nums">{{ badgeCount()! > 99 ? '99+' : badgeCount() }}</span>
      } @else if (badgeDot()) {
        <span class="badge-dot" aria-hidden="true"></span>
      }
    </button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      .ca-icon-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--radius-pill);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .size-sm {
        width: 32px;
        height: 32px;
      }
      .size-sm .icon-glyph {
        font-size: 18px;
      }

      .size-md {
        width: var(--touch-desktop);
        height: var(--touch-desktop);
      }
      .size-md .icon-glyph {
        font-size: 22px;
      }

      .size-lg {
        width: var(--touch-min);
        height: var(--touch-min);
      }
      .size-lg .icon-glyph {
        font-size: 24px;
      }

      @media (pointer: coarse) {
        .size-sm,
        .size-md {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }

      .variant-standard {
        color: var(--on-surface);
      }
      @media (hover: hover) {
        .variant-standard:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .variant-standard:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }
      .variant-standard.is-selected {
        color: var(--accent-text);
      }

      .variant-tonal {
        background-color: var(--surface-variant);
        color: var(--on-surface);
      }
      @media (hover: hover) {
        .variant-tonal:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .variant-tonal:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }
      .variant-tonal.is-selected {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .variant-filled {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }
      @media (hover: hover) {
        .variant-filled:hover:not(:disabled) {
          background-color: var(--accent-hover);
        }
      }
      .variant-filled:active:not(:disabled) {
        background-color: var(--accent-pressed);
      }

      .variant-danger {
        color: var(--error);
      }
      @media (hover: hover) {
        .variant-danger:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }
      .variant-danger:active:not(:disabled) {
        background-color: color-mix(in srgb, var(--error) 12%, transparent);
      }

      .variant-immersive {
        background-color: var(--chrome-fill);
        color: var(--chrome-fg);
      }
      @media (hover: hover) {
        .variant-immersive:hover:not(:disabled) {
          opacity: 0.9;
        }
      }
      .variant-immersive:active:not(:disabled) {
        opacity: 0.8;
      }

      .ca-icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .ca-icon-btn:disabled {
        cursor: not-allowed;
        opacity: var(--opacity-disabled-fg);
      }

      .badge-count {
        position: absolute;
        inset-block-start: 1px;
        inset-inline-end: 1px;
        min-width: 16px;
        height: 16px;
        padding-inline: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: 10px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
      }

      .badge-dot {
        position: absolute;
        inset-block-start: 6px;
        inset-inline-end: 6px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: var(--error);
      }
    `,
  ],
})
export class CaIconButtonComponent {
  readonly icon = input.required<string>();
  readonly label = input.required<string>();
  readonly variant = input<CaIconButtonVariant>('standard');
  readonly size = input<CaIconButtonSize>('md');
  readonly selected = input(false);
  readonly filledIcon = input(false);
  readonly badgeCount = input<number | undefined>(undefined);
  readonly badgeDot = input(false);
  readonly disabled = input(false);

  readonly clicked = output<MouseEvent>();

  protected onClick(event: MouseEvent): void {
    if (this.disabled()) return;
    this.clicked.emit(event);
  }
}

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type CaChipVariant = 'filter' | 'choice' | 'action' | 'input';
export type CaChipSize = 'sm' | 'md';

@Component({
  selector: 'ca-chip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="ca-chip" [class]="'ca-chip size-' + size()"
          [class.is-selected]="selected()" [class.is-disabled]="disabled()" [class.is-filled]="filled()">
      <button
        type="button"
        class="chip-main"
        [disabled]="disabled()"
        [attr.aria-pressed]="variant() === 'filter' || variant() === 'choice' ? selected() : null"
        (click)="clicked.emit($event)"
      >
        @if (selected() && variant() === 'filter' && !leadingIcon()) {
          <span class="material-symbols-rounded chip-icon" aria-hidden="true">check</span>
        } @else if (leadingIcon()) {
          <span class="material-symbols-rounded chip-icon" aria-hidden="true">{{ leadingIcon() }}</span>
        }
        <ng-content select="[chipAvatar]" />
        <span class="chip-label">{{ label() }}</span>
      </button>
      @if (removable() && !disabled()) {
        <button
          type="button"
          class="chip-remove"
          [attr.aria-label]="'Remove ' + label()"
          (click)="$event.stopPropagation(); removed.emit($event)"
        >
          <span class="material-symbols-rounded" aria-hidden="true">close</span>
        </button>
      }
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      .ca-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        user-select: none;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .size-sm {
        min-height: var(--control-sm, 32px);
        --ca-chip-padding: var(--space-3);
        font-size: var(--text-label-md);
      }
      .size-sm .chip-icon {
        font-size: 16px;
      }

      .size-md {
        min-height: 36px;
        --ca-chip-padding: 14px;
        font-size: var(--text-label-lg);
      }
      .size-md .chip-icon {
        font-size: 18px;
      }

      @media (pointer: coarse) {
        .size-sm,
        .size-md {
          min-height: var(--touch-desktop, 40px);
        }

        .chip-remove {
          width: 28px;
          height: 28px;
        }
      }

      @media (hover: hover) {
        .ca-chip:hover:not(.is-disabled):not(.is-selected):not(.is-filled) {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }
        .ca-chip.is-selected:hover:not(.is-disabled):not(.is-filled) {
          background-color: color-mix(in srgb, var(--ca-chip-selected-bg, var(--accent-text)) 92%, var(--ca-chip-selected-fg, var(--on-accent)));
        }
        .ca-chip.is-filled:hover:not(.is-disabled) {
          background-color: color-mix(in srgb, var(--accent-text) 92%, var(--on-accent));
          border-color: color-mix(in srgb, var(--accent-text) 92%, var(--on-accent));
        }
      }

      .ca-chip:active:not(.is-disabled):not(.is-selected):not(.is-filled) {
        background-color: color-mix(in srgb, var(--on-surface) 10%, transparent);
      }
      .ca-chip.is-selected:active:not(.is-disabled):not(.is-filled) {
        background-color: color-mix(in srgb, var(--ca-chip-selected-bg, var(--accent-text)) 88%, var(--ca-chip-selected-fg, var(--on-accent)));
      }
      .ca-chip.is-filled:active:not(.is-disabled) {
        background-color: color-mix(in srgb, var(--accent-text) 88%, var(--on-accent));
        border-color: color-mix(in srgb, var(--accent-text) 88%, var(--on-accent));
      }

      .ca-chip.is-selected {
        background-color: var(--ca-chip-selected-bg, var(--accent-text));
        border-color: var(--ca-chip-selected-border, var(--accent-text));
        color: var(--ca-chip-selected-fg, var(--on-accent));
      }

      .ca-chip.is-filled {
        background-color: var(--accent-text);
        border-color: var(--accent-text);
        color: var(--on-accent);
      }

      .ca-chip.is-disabled {
        cursor: not-allowed;
        opacity: var(--opacity-disabled-fg);
      }

      .chip-main {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 100%;
        padding-inline: var(--ca-chip-padding);
        border-radius: inherit;
        color: inherit;
        font: inherit;
      }

      .chip-main:focus-visible,
      .chip-remove:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .chip-main:disabled {
        cursor: not-allowed;
      }

      .ca-chip:has(.chip-remove) .chip-main {
        padding-inline-end: 0;
      }

      .chip-label {
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 220px;
      }

      .chip-remove {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        margin-inline-end: calc(var(--ca-chip-padding) - 6px);
        border-radius: 50%;
        color: inherit;
      }
      .chip-remove .material-symbols-rounded {
        font-size: 14px;
      }
      @media (hover: hover) {
        .chip-remove:hover {
          background-color: color-mix(in srgb, currentColor 14%, transparent);
        }
      }
    `,
  ],
})
export class CaChipComponent {
  readonly label = input.required<string>();
  readonly variant = input<CaChipVariant>('filter');
  readonly size = input<CaChipSize>('sm');
  readonly selected = input(false);
  readonly filled = input(false);
  readonly leadingIcon = input<string | undefined>(undefined);
  readonly removable = input(false);
  readonly disabled = input(false);

  readonly clicked = output<Event>();
  readonly removed = output<Event>();
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface CaSegment<T = string> {
  value: T;
  label?: string;
  icon?: string;
  ariaLabel?: string;
}

@Component({
  selector: 'ca-segmented-control',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-segmented"
      [class]="'ca-segmented size-' + size()"
      [class.full-width]="fullWidth()"
      role="radiogroup"
      [attr.aria-label]="ariaLabel() || null"
      (keydown)="moveFocus($event)"
    >
      @for (seg of segments(); track seg.value) {
        <button
          type="button"
          role="radio"
          class="seg-btn"
          [class.is-active]="seg.value === value()"
          [attr.aria-checked]="seg.value === value()"
          [attr.aria-label]="seg.ariaLabel ?? seg.label"
          [attr.tabindex]="seg.value === focusableValue() ? 0 : -1"
          [disabled]="disabled()"
          (click)="select(seg.value)"
        >
          @if (seg.icon) {
            <span class="material-symbols-rounded seg-icon" aria-hidden="true">{{ seg.icon }}</span>
          } @else if (seg.value === value()) {
            <span class="material-symbols-rounded seg-icon" aria-hidden="true">check</span>
          }
          @if (seg.label) {
            <span class="seg-label">{{ seg.label }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        min-width: 0;
        max-width: 100%;
      }

      .ca-segmented {
        display: inline-flex;
        align-items: stretch;
        max-width: 100%;
        overflow-x: auto;
        scrollbar-width: none;
        border-radius: var(--radius-pill);
        background-color: transparent;
        border: var(--border-hairline) solid var(--surface-border-strong);
      }

      .ca-segmented::-webkit-scrollbar {
        display: none;
      }

      .full-width {
        width: 100%;
      }
      .full-width .seg-btn {
        flex: 1 0 auto;
        min-width: 0;
      }

      .seg-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .seg-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        flex-shrink: 0;
        padding-inline: var(--space-4);
        color: var(--on-surface);
        font-weight: 500;
        white-space: nowrap;
        border-inline-end: var(--border-hairline) solid var(--surface-border-strong);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .seg-btn:last-child {
        border-inline-end: none;
      }

      .seg-btn:focus-visible {
        position: relative;
        z-index: 1;
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: -2px;
      }

      .size-sm .seg-btn {
        height: 32px;
        padding-inline: var(--space-3);
        font-size: var(--text-label-md);
      }
      .size-md .seg-btn {
        height: 40px;
        font-size: var(--text-label-lg);
      }

      @media (pointer: coarse) {
        .size-sm .seg-btn,
        .size-md .seg-btn {
          min-height: var(--touch-desktop);
        }
      }

      .seg-icon {
        font-size: 18px;
      }

      @media (hover: hover) {
        .seg-btn:hover:not(.is-active):not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .seg-btn.is-active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 600;
      }

      .seg-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }
    `,
  ],
})
export class CaSegmentedControlComponent<T = string> {
  readonly segments = input.required<readonly CaSegment<T>[]>();
  readonly value = input.required<T>();
  readonly size = input<'sm' | 'md'>('md');
  readonly fullWidth = input(false);
  readonly disabled = input(false);
  readonly ariaLabel = input<string | undefined>(undefined);

  readonly valueChange = output<T>();

  protected readonly focusableValue = computed(() => {
    const list = this.segments();
    return list.some((s) => s.value === this.value()) ? this.value() : list[0]?.value;
  });

  protected select(val: T): void {
    if (this.disabled() || val === this.value()) return;
    this.valueChange.emit(val);
  }

  protected moveFocus(event: KeyboardEvent): void {
    if (this.disabled()) return;
    const list = event.currentTarget as HTMLElement;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;

    let next: number;
    if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = buttons.length - 1;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const rtl = getComputedStyle(list).direction === 'rtl';
      const forward = (event.key === 'ArrowRight') !== rtl;
      next = (current + (forward ? 1 : -1) + buttons.length) % buttons.length;
    } else {
      return;
    }

    event.preventDefault();
    buttons[next].focus();
    const nextSeg = this.segments()[next];
    if (nextSeg && nextSeg.value !== this.value()) {
      this.valueChange.emit(nextSeg.value);
    }
  }
}

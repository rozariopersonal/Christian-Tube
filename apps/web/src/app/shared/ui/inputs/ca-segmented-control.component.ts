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
          }
          @if (seg.label) {
            <span>{{ seg.label }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
      }

      .ca-segmented {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        max-width: 100%;
        padding: 3px;
        overflow-x: auto;
        scrollbar-width: none;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
      }

      .ca-segmented::-webkit-scrollbar {
        display: none;
      }

      .full-width {
        width: 100%;
      }
      .full-width .seg-btn {
        flex: 1;
        min-width: 0;
      }

      .seg-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        flex-shrink: 0;
        padding-inline: var(--space-3);
        border-radius: calc(var(--radius-md) - 2px);
        color: var(--on-surface-muted);
        font-weight: 600;
        white-space: nowrap;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .seg-btn:focus-visible {
        position: relative;
        z-index: 1;
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .size-sm .seg-btn {
        height: 28px;
        font-size: var(--text-label-md);
      }
      .size-md .seg-btn {
        height: 34px;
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
          color: var(--on-surface);
        }
      }

      .seg-btn.is-active {
        background-color: var(--surface);
        color: var(--on-surface);
        box-shadow: var(--shadow-1);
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

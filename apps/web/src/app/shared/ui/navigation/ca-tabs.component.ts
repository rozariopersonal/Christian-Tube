import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface CaTabItem {
  id: string;
  label: string;
  icon?: string;
  badgeCount?: number;
}

@Component({
  selector: 'ca-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-tabs"
      [class]="'ca-tabs variant-' + variant()"
      [class.is-scrollable]="scrollable()"
      role="tablist"
      [attr.aria-label]="label()"
      (keydown)="moveFocus($event)"
    >
      @for (tab of tabs(); track tab.id) {
        <button
          type="button"
          role="tab"
          class="tab-btn"
          [class.is-active]="tab.id === activeId()"
          [attr.aria-selected]="tab.id === activeId()"
          [attr.tabindex]="tab.id === focusableId() ? 0 : -1"
          (click)="tabChange.emit(tab.id)"
        >
          @if (tab.icon) {
            <span class="material-symbols-rounded tab-icon" aria-hidden="true">{{ tab.icon }}</span>
          }
          <span>{{ tab.label }}</span>
          @if (tab.badgeCount !== undefined && tab.badgeCount > 0) {
            <span class="tab-badge tabular-nums">{{ tab.badgeCount }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-tabs {
        display: flex;
        align-items: center;
        gap: var(--space-1);
      }

      .is-scrollable {
        overflow-x: auto;
        scrollbar-width: none;
      }
      .is-scrollable::-webkit-scrollbar {
        display: none;
      }

      .variant-underline {
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .variant-pill {
        gap: var(--space-2);
      }

      .tab-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        flex-shrink: 0;
        white-space: nowrap;
        font-size: var(--text-label-lg);
        font-weight: 600;
        color: var(--on-surface-muted);
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .tab-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .variant-underline .tab-btn {
        height: 44px;
        padding-inline: var(--space-4);
      }
      @media (hover: hover) {
        .variant-underline .tab-btn:hover:not(.is-active) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }
      .variant-underline .tab-btn::after {
        content: '';
        position: absolute;
        inset-inline: var(--space-3);
        inset-block-end: 0;
        height: 3px;
        border-radius: 3px 3px 0 0;
        background-color: transparent;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }
      .variant-underline .tab-btn.is-active {
        color: var(--accent-text);
      }
      .variant-underline .tab-btn.is-active::after {
        background-color: var(--accent-text);
      }

      .variant-pill .tab-btn {
        height: 36px;
        padding-inline: var(--space-4);
        border-radius: var(--radius-pill);
      }
      @media (hover: hover) {
        .variant-pill .tab-btn:hover:not(.is-active) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }
      .variant-pill .tab-btn.is-active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      @media (pointer: coarse) {
        .variant-underline .tab-btn {
          min-height: var(--touch-min);
        }

        .variant-pill .tab-btn {
          min-height: var(--touch-desktop);
        }
      }

      .tab-icon {
        font-size: 18px;
      }

      .tab-badge {
        padding: 1px 6px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: var(--text-label-sm);
      }
      .tab-btn.is-active .tab-badge {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }
    `,
  ],
})
export class CaTabsComponent {
  readonly tabs = input.required<readonly CaTabItem[]>();
  readonly activeId = input.required<string>();
  readonly variant = input<'underline' | 'pill'>('underline');
  readonly scrollable = input(true);
  readonly label = input<string>();

  protected readonly focusableId = computed(() =>
    this.tabs().some((tab) => tab.id === this.activeId()) ? this.activeId() : this.tabs()[0]?.id,
  );

  readonly tabChange = output<string>();
  protected moveFocus(event: KeyboardEvent): void {
    const list = event.currentTarget as HTMLElement;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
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
      return; // Native Enter and Space activate the focused tab.
    }

    event.preventDefault();
    buttons[next].focus();
    // These tabs switch already-renderable content, so follow focus.
    if (next !== current) this.tabChange.emit(this.tabs()[next].id);
  }
}

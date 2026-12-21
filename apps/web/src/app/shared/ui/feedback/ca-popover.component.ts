import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

export interface CaMenuItem {
  id: string;
  label: string;
  icon?: string;
  destructive?: boolean;
  disabled?: boolean;
}

@Component({
  selector: 'ca-popover',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.escape)': 'onEscape()',
  },
  template: `
    <div class="ca-pop-wrap">
      <div class="pop-trigger" [attr.aria-expanded]="open()" (click)="toggle()">
        <ng-content select="[popoverTrigger]" />
      </div>

      @if (open()) {
        <div class="pop-backdrop" (click)="open.set(false)"></div>
        <div
          class="pop-panel"
          [class.align-end]="align() === 'end'"
          [attr.role]="items().length ? 'menu' : 'dialog'"
          [attr.aria-label]="ariaLabel() || null"
          tabindex="-1"
          (keydown.escape)="open.set(false)"
        >
          @if (items().length) {
            @for (item of items(); track item.id) {
              <button
                type="button"
                role="menuitem"
                class="menu-item"
                [class.is-destructive]="item.destructive"
                [disabled]="item.disabled"
                (click)="pick(item)"
              >
                @if (item.icon) {
                  <span class="material-symbols-rounded item-icon" aria-hidden="true">{{ item.icon }}</span>
                }
                <span>{{ item.label }}</span>
              </button>
            }
          } @else {
            <ng-content />
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-block;
      }

      .ca-pop-wrap {
        position: relative;
        display: inline-flex;
      }

      .pop-backdrop {
        position: fixed;
        inset: 0;
        z-index: calc(var(--z-popover) - 1);
      }

      .pop-panel {
        position: absolute;
        inset-block-start: calc(100% + 6px);
        inset-inline-start: 0;
        z-index: var(--z-popover);
        min-width: 196px;
        max-width: min(320px, calc(100vw - 2 * var(--space-4)));
        background-color: var(--surface-elevated);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-2);
        padding: 6px;
      }

      .pop-panel:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .pop-panel.align-end {
        inset-inline-start: auto;
        inset-inline-end: 0;
      }

      .menu-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 36px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .menu-item:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .menu-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .menu-item.is-destructive {
        color: var(--error);
      }
      @media (hover: hover) {
        .menu-item.is-destructive:hover:not(:disabled) {
          background-color: var(--error-soft);
        }
      }

      .menu-item:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .item-icon {
        font-size: 18px;
      }
    `,
  ],
})
export class CaPopoverComponent {
  readonly items = input<readonly CaMenuItem[]>([]);
  readonly align = input<'start' | 'end'>('start');
  readonly ariaLabel = input<string | undefined>(undefined);

  readonly itemSelected = output<CaMenuItem>();

  protected readonly open = signal(false);

  protected onEscape(): void {
    if (this.open()) this.open.set(false);
  }

  protected toggle(): void {
    this.open.set(!this.open());
  }

  protected pick(item: CaMenuItem): void {
    if (item.disabled) return;
    this.itemSelected.emit(item);
    this.open.set(false);
  }
}

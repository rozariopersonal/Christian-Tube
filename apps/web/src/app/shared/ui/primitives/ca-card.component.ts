import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type CaCardVariant = 'outlined' | 'tonal' | 'elevated';
export type CaCardPadding = 'none' | 'sm' | 'md' | 'lg';

@Component({
  selector: 'ca-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-card"
      [class]="'ca-card variant-' + variant() + ' pad-' + padding()"
      [class.is-interactive]="interactive() && !disabled()"
      [class.is-selected]="selected()"
      [class.is-disabled]="disabled()"
      [attr.role]="interactive() ? 'button' : null"
      [attr.tabindex]="interactive() && !disabled() ? 0 : null"
      [attr.aria-disabled]="interactive() && disabled() ? 'true' : null"
      [attr.aria-pressed]="interactive() && selected() ? 'true' : null"
      (click)="onClick($event)"
      (keydown.enter)="onClick($event)"
      (keydown.space)="onKeySpace($event)"
    >
      <ng-content />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-card {
        border-radius: var(--radius-lg);
        border: var(--border-hairline) solid transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .variant-outlined {
        background-color: var(--surface);
        border-color: var(--surface-border);
      }

      .variant-tonal {
        background-color: var(--surface-variant);
      }

      .variant-elevated {
        background-color: var(--surface-elevated);
        border-color: var(--surface-border);
        box-shadow: var(--shadow-1);
      }

      .pad-none {
        padding: 0;
      }
      .pad-sm {
        padding: var(--space-3);
      }
      .pad-md {
        padding: var(--space-4);
      }
      .pad-lg {
        padding: var(--space-5);
      }

      .is-interactive {
        cursor: pointer;
      }
      @media (hover: hover) {
        .is-interactive:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }
        .is-interactive.is-selected:hover {
          border-color: var(--accent);
        }
      }
      .is-interactive:active {
        background-color: color-mix(in srgb, var(--on-surface) 8%, transparent);
      }
      .is-interactive:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .is-selected {
        border-color: var(--accent);
        box-shadow: inset 0 0 0 1px var(--accent);
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
        pointer-events: none;
      }
    `,
  ],
})
export class CaCardComponent {
  readonly variant = input<CaCardVariant>('outlined');
  readonly padding = input<CaCardPadding>('md');
  readonly interactive = input(false);
  readonly selected = input(false);
  readonly disabled = input(false);

  readonly clicked = output<Event>();

  protected onClick(event: Event): void {
    if (!this.interactive() || this.disabled()) return;
    this.clicked.emit(event);
  }

  protected onKeySpace(event: Event): void {
    if (!this.interactive() || this.disabled()) return;
    event.preventDefault();
    this.clicked.emit(event);
  }
}

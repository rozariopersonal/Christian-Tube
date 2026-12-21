import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ca-list-tile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-list-tile"
      [class.is-dense]="dense()"
      [class.is-interactive]="interactive() && !disabled()"
      [class.is-selected]="selected()"
      [class.is-destructive]="destructive()"
      [class.is-disabled]="disabled()"
      [class.has-divider]="showDivider()"
      [attr.role]="interactive() ? 'button' : null"
      [attr.tabindex]="interactive() && !disabled() ? 0 : null"
      [attr.aria-disabled]="interactive() && disabled() ? 'true' : null"
      [attr.aria-pressed]="interactive() && selected() ? 'true' : null"
      (click)="onClick($event)"
      (keydown.enter)="onClick($event)"
      (keydown.space)="onKeySpace($event)"
    >
      <div class="tile-leading">
        @if (leadingIcon()) {
          <span class="material-symbols-rounded leading-icon" aria-hidden="true">{{ leadingIcon() }}</span>
        }
        <ng-content select="[tileLeading]" />
      </div>

      <div class="tile-body">
        <div class="tile-title">{{ title() }}</div>
        @if (subtitle()) {
          <div class="tile-subtitle">{{ subtitle() }}</div>
        }
      </div>

      <div class="tile-trailing">
        <ng-content select="[tileTrailing]" />
        @if (showChevron()) {
          <span class="material-symbols-rounded chevron" aria-hidden="true">chevron_right</span>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-list-tile {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: 52px;
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .is-dense {
        min-height: 44px;
        padding: var(--space-2) var(--space-3);
      }

      .has-divider {
        border-radius: 0;
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .is-interactive {
        cursor: pointer;
      }
      @media (hover: hover) {
        .is-interactive:not(.is-selected):hover {
          background-color: var(--surface-hover);
        }
        .is-interactive.is-selected:hover {
          background-color: color-mix(in srgb, var(--accent) 20%, transparent);
        }
      }
      .is-interactive:not(.is-selected):active {
        background-color: color-mix(in srgb, var(--on-surface) 8%, transparent);
      }
      .is-interactive.is-selected:active {
        background-color: color-mix(in srgb, var(--accent) 26%, transparent);
      }
      .is-interactive:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .is-selected {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .is-destructive {
        color: var(--error);
      }

      .is-disabled {
        opacity: 0.42;
        pointer-events: none;
      }

      .tile-leading {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
      }
      .tile-leading:empty {
        display: none;
      }

      .leading-icon {
        font-size: 22px;
        color: var(--on-surface-muted);
      }
      .is-selected .leading-icon {
        color: var(--accent-text);
      }
      .is-destructive .leading-icon {
        color: var(--error);
      }

      .tile-body {
        flex: 1;
        min-width: 0;
      }

      .tile-title {
        font-size: var(--text-title-sm);
        font-weight: 600;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .tile-subtitle {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.35;
        margin-top: 2px;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .tile-trailing {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
      }
      .tile-trailing:empty {
        display: none;
      }

      .chevron {
        font-size: 20px;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class CaListTileComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | undefined>(undefined);
  readonly leadingIcon = input<string | undefined>(undefined);
  readonly dense = input(false);
  readonly interactive = input(true);
  readonly selected = input(false);
  readonly destructive = input(false);
  readonly disabled = input(false);
  readonly showDivider = input(false);
  readonly showChevron = input(false);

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

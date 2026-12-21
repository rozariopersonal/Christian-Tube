import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'ca-top-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="ca-top-bar" [class.is-pinned]="pinned()">
      <div class="bar-start">
        <ng-content select="[barStart]" />
        <div class="bar-titles">
          <h1 class="bar-title">{{ title() }}</h1>
          @if (subtitle()) {
            <p class="bar-subtitle">{{ subtitle() }}</p>
          }
        </div>
      </div>
      <div class="bar-actions">
        <ng-content select="[barActions]" />
      </div>
    </header>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-top-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        min-width: 0;
        min-height: var(--topbar-height);
        padding-inline: var(--space-4);
        background-color: var(--surface);
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      :host-context([data-theme='dark']) .ca-top-bar {
        background-color: var(--bg);
      }

      @media (min-width: 600px) {
        .ca-top-bar {
          padding-inline: var(--space-6);
        }
      }

      .is-pinned {
        position: sticky;
        top: var(--shell-top-offset);
        z-index: var(--z-sticky);
      }

      .bar-start {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-width: 0;
        flex: 1;
      }

      .bar-titles {
        min-width: 0;
      }

      .bar-title {
        margin: 0;
        font-size: var(--text-title-lg);
        font-weight: 600;
        line-height: 1.3;
        color: var(--on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .bar-subtitle {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .bar-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        flex-shrink: 0;
      }
    `,
  ],
})
export class CaTopBarComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | undefined>(undefined);
  readonly pinned = input(false);
}

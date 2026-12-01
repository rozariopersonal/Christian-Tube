import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'ca-divider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (orientation() === 'vertical') {
      <span class="ca-divider-vertical" role="separator" aria-orientation="vertical"></span>
    } @else if (label()) {
      <div class="ca-divider-labeled" role="separator">
        <span class="line"></span>
        <span class="label">{{ label() }}</span>
        <span class="line"></span>
      </div>
    } @else {
      <hr
        class="ca-divider-horizontal"
        [style.margin-inline-start.px]="insetStart()"
        [style.margin-inline-end.px]="insetEnd()"
      />
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-divider-horizontal {
        border: 0;
        border-top: var(--border-hairline) solid var(--surface-border);
        margin-block: 0;
      }

      .ca-divider-vertical {
        display: inline-block;
        width: 1px;
        align-self: stretch;
        min-height: 20px;
        background-color: var(--surface-border);
      }

      .ca-divider-labeled {
        display: flex;
        align-items: center;
        gap: var(--space-3);
      }

      .ca-divider-labeled .line {
        flex: 1;
        height: 1px;
        background-color: var(--surface-border);
      }

      .ca-divider-labeled .label {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
      }
    `,
  ],
})
export class CaDividerComponent {
  readonly orientation = input<'horizontal' | 'vertical'>('horizontal');
  readonly insetStart = input(0);
  readonly insetEnd = input(0);
  readonly label = input<string | undefined>(undefined);
}

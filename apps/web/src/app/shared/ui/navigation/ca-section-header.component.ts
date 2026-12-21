import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';

@Component({
  selector: 'ca-section-header',
  standalone: true,
  imports: [CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-section-header">
      <div class="header-copy">
        <h2 class="header-title font-display">{{ title() }}</h2>
        @if (subtitle()) {
          <p class="header-subtitle">{{ subtitle() }}</p>
        }
      </div>
      @if (actionLabel()) {
        <ca-button
          variant="ghost"
          size="sm"
          [label]="actionLabel()"
          [trailingIcon]="actionIcon()"
          (clicked)="actionClick.emit($event)"
        />
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-section-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-1) var(--space-3);
        padding-block: var(--space-4) var(--space-3);
      }

      .header-copy {
        flex: 1;
        min-width: 0;
      }

      .header-title {
        margin: 0;
        font-size: var(--text-headline-md);
        font-weight: 600;
        line-height: 1.3;
        color: var(--on-surface);
        overflow-wrap: anywhere;
      }

      .header-subtitle {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
      }
    `,
  ],
})
export class CaSectionHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | undefined>(undefined);
  readonly actionLabel = input<string | undefined>(undefined);
  readonly actionIcon = input<string | undefined>('chevron_right');

  readonly actionClick = output<MouseEvent>();
}

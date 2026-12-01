import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';

@Component({
  selector: 'ca-empty-state',
  standalone: true,
  imports: [CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-empty-state">
      <div class="empty-circle" aria-hidden="true">
        <span class="material-symbols-rounded">{{ icon() }}</span>
      </div>
      <h3 class="empty-title">{{ title() }}</h3>
      @if (description()) {
        <p class="empty-desc">{{ description() }}</p>
      }
      @if (actionLabel()) {
        <ca-button [label]="actionLabel()" (clicked)="actionClick.emit()" />
      }
    </div>
  `,
  styles: [
    `
      .ca-empty-state {
        max-width: 360px;
        margin-inline: auto;
        padding: var(--space-8) var(--space-4);
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
      }

      .empty-circle {
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: var(--space-4);
      }

      .empty-circle .material-symbols-rounded {
        font-size: 32px;
      }

      .empty-title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-title-md);
        font-weight: 600;
      }

      .empty-desc {
        margin: 0 0 var(--space-5);
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        line-height: 1.5;
      }
    `,
  ],
})
export class CaEmptyStateComponent {
  readonly icon = input('inbox');
  readonly title = input.required<string>();
  readonly description = input<string | undefined>(undefined);
  readonly actionLabel = input<string | undefined>(undefined);

  readonly actionClick = output<void>();
}

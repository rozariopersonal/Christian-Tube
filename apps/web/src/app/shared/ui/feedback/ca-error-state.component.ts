import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';
import { CaBannerComponent } from './ca-banner.component';

@Component({
  selector: 'ca-error-state',
  standalone: true,
  imports: [CaButtonComponent, CaBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'inline') {
      <ca-banner
        variant="error"
        [title]="title()"
        [message]="message()"
        [actionLabel]="retryLabel()"
        (actionClick)="retry.emit()"
      />
    } @else {
      <div class="ca-error-full" role="alert">
        <div class="error-circle" aria-hidden="true">
          <span class="material-symbols-rounded">error_outline</span>
        </div>
        <h3 class="error-title">{{ title() }}</h3>
        <p class="error-msg">{{ message() }}</p>
        <ca-button
          variant="tonal"
          [label]="retryLabel()"
          [loading]="retrying()"
          leadingIcon="refresh"
          (clicked)="retry.emit()"
        />
      </div>
    }
  `,
  styles: [
    `
      .ca-error-full {
        max-width: 360px;
        margin-inline: auto;
        padding: var(--space-8) var(--space-4);
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
      }

      .error-circle {
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background-color: var(--error-soft);
        color: var(--error);
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: var(--space-4);
      }

      .error-circle .material-symbols-rounded {
        font-size: 32px;
      }

      .error-title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-title-md);
        font-weight: 600;
      }

      .error-msg {
        margin: 0 0 var(--space-5);
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class CaErrorStateComponent {
  readonly variant = input<'full' | 'inline'>('full');
  readonly title = input('Something went wrong');
  readonly message = input('Please check your connection and try again.');
  readonly retryLabel = input('Retry');
  readonly retrying = input(false);

  readonly retry = output<void>();
}

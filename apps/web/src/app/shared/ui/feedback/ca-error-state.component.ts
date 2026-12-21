import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaEmptyStateComponent } from './ca-empty-state.component';
import { CaBannerComponent } from './ca-banner.component';

@Component({
  selector: 'ca-error-state',
  standalone: true,
  imports: [CaEmptyStateComponent, CaBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'inline') {
      <ca-banner
        variant="error"
        [title]="title()"
        [message]="message()"
        [actionLabel]="retryLabel()"
        [actionLoading]="retrying()"
        (actionClick)="retry.emit()"
      />
    } @else {
      <ca-empty-state
        icon="error_outline"
        [error]="true"
        [title]="title()"
        [description]="message()"
        [actionLabel]="retryLabel()"
        [actionLoading]="retrying()"
        (actionClick)="retry.emit()"
      />
    }
  `,
})
export class CaErrorStateComponent {
  readonly variant = input<'full' | 'inline'>('full');
  readonly title = input('Something went wrong');
  readonly message = input('Please check your connection and try again.');
  readonly retryLabel = input('Retry');
  readonly retrying = input(false);

  readonly retry = output<void>();
}

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';

export type CaScrollFooterState = 'idle' | 'loading' | 'error' | 'end';

@Component({
  selector: 'ca-infinite-scroll-footer',
  standalone: true,
  imports: [CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-scroll-footer">
      @switch (state()) {
        @case ('loading') {
          <span class="footer-spinner" role="progressbar" aria-label="Loading more"></span>
        }
        @case ('error') {
          <span class="footer-text" role="alert" aria-live="assertive">Couldn't load more items.</span>
          <ca-button variant="ghost" size="sm" label="Retry" (clicked)="retry.emit()" />
        }
        @case ('end') {
          <span class="footer-end" role="status" aria-live="polite">{{ endLabel() }}</span>
        }
      }
    </div>
  `,
  styles: [
    `
      .ca-scroll-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        padding: var(--space-6) var(--space-4);
        text-align: center;
      }

      .footer-spinner {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 2.5px solid var(--surface-border);
        border-top-color: var(--accent);
        animation: caSpinFoot 650ms linear infinite;
      }

      @keyframes caSpinFoot {
        to {
          transform: rotate(360deg);
        }
      }

      .footer-text {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .footer-end {
        font-size: var(--text-body-sm);
        color: var(--on-surface-disabled);
      }
    `,
  ],
})
export class CaInfiniteScrollFooterComponent {
  readonly state = input<CaScrollFooterState>('idle');
  readonly endLabel = input("You've reached the end");

  readonly retry = output<void>();
}

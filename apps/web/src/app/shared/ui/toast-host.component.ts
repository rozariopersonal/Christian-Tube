import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-host',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-host" role="status" aria-live="polite" aria-atomic="false">
      @for (toast of toastService.toasts(); track toast.id) {
        <div
          class="toast-item"
          [class.tone-success]="toast.tone === 'success'"
          [class.tone-error]="toast.tone === 'error'"
          [attr.role]="toast.tone === 'error' ? 'alert' : null"
          [attr.aria-live]="toast.tone === 'error' ? 'assertive' : null"
        >
          <span class="material-symbols-rounded toast-icon" aria-hidden="true">
            @if (toast.tone === 'success') {
              check_circle
            } @else if (toast.tone === 'error') {
              error
            } @else {
              info
            }
          </span>
          <span class="toast-msg">{{ toast.message }}</span>
          <button
            type="button"
            class="toast-close"
            aria-label="Dismiss notification"
            (click)="toastService.dismiss(toast.id)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-host {
        position: fixed;
        left: 50%;
        bottom: calc(var(--shell-bottom-offset, 0px) + var(--space-4));
        transform: translateX(-50%);
        z-index: var(--z-toast);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        width: min(calc(100vw - 2 * var(--space-4)), 420px);
        pointer-events: none;
      }

      .toast-item {
        pointer-events: auto;
        width: 100%;
        box-sizing: border-box;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background-color: var(--surface-elevated);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-inline-start-width: var(--border-accent-bar);
        border-inline-start-color: var(--accent);
        box-shadow: var(--shadow-3);
        font-size: var(--text-body-sm);
        font-weight: 500;
      }

      .toast-item.tone-success {
        border-inline-start-color: var(--success);
      }

      .toast-item.tone-success .toast-icon {
        color: var(--success);
      }

      .toast-item.tone-error {
        border-color: var(--error);
        border-inline-start-color: var(--error);
      }

      .toast-item.tone-error .toast-icon {
        color: var(--error);
      }

      .toast-icon {
        font-size: var(--icon-md);
        flex-shrink: 0;
        color: var(--accent-text);
      }

      .toast-msg {
        flex: 1;
        min-width: 0;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .toast-close {
        width: var(--control-sm);
        height: var(--control-sm);
        border: none;
        background: transparent;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        flex-shrink: 0;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .toast-close:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .toast-close:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .toast-close .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      @media (pointer: coarse) {
        .toast-close {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }
    `,
  ],
})
export class ToastHostComponent {
  readonly toastService = inject(ToastService);
}

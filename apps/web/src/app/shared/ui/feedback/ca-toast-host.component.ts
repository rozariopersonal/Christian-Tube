import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';
import { CaIconButtonComponent } from '../primitives/ca-icon-button.component';
import { CaToastService, CaToastVariant } from './ca-toast.service';

const TOAST_ICONS: Record<CaToastVariant, string> = {
  neutral: 'info',
  success: 'check_circle',
  warning: 'warning_amber',
  error: 'error_outline',
};

@Component({
  selector: 'ca-toast-host',
  standalone: true,
  imports: [CaButtonComponent, CaIconButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (toast.current(); as t) {
      <div
        class="ca-toast"
        [class]="'ca-toast variant-' + t.variant"
      >
        <span class="material-symbols-rounded toast-icon" aria-hidden="true">
          {{ iconFor(t.variant) }}
        </span>
        <span
          class="toast-msg"
          [attr.role]="t.variant === 'error' ? 'alert' : 'status'"
          [attr.aria-live]="t.variant === 'error' ? 'assertive' : 'polite'"
        >{{ t.message }}</span>
        <div class="toast-actions">
          @if (t.actionLabel) {
            <ca-button
              variant="ghost"
              size="sm"
              [label]="t.actionLabel"
              (clicked)="onAction(t.onAction)"
            />
          }
          <ca-icon-button icon="close" label="Dismiss" size="sm" (clicked)="toast.dismiss()" />
        </div>
      </div>
    }
  `,
  styles: [
    `
      .ca-toast {
        position: fixed;
        z-index: var(--z-toast);
        inset-block-end: calc(var(--bottom-clearance) + var(--space-4));
        inset-inline: var(--space-4);
        margin-inline: auto;
        max-width: min(420px, calc(100vw - 2 * var(--space-4)));
        min-width: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        background-color: var(--surface-elevated);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-inline-start-width: var(--border-accent-bar);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-3);
      }

      @media (min-width: 600px) {
        .ca-toast {
          inset-inline-start: auto;
          inset-inline-end: var(--space-6);
          inset-block-end: var(--space-6);
          margin-inline: 0;
          min-width: 260px;
        }
      }

      .variant-neutral {
        border-inline-start-color: var(--accent);
      }
      .variant-neutral .toast-icon {
        color: var(--accent-text);
      }

      .variant-success {
        border-inline-start-color: var(--success);
      }
      .variant-success .toast-icon {
        color: var(--success);
      }

      .variant-warning {
        border-inline-start-color: var(--warning);
      }
      .variant-warning .toast-icon {
        color: var(--warning);
      }

      .variant-error {
        border-inline-start-color: var(--error);
      }
      .variant-error .toast-icon {
        color: var(--error);
      }

      .toast-icon {
        font-size: 20px;
        flex-shrink: 0;
      }

      .toast-msg {
        flex: 1 1 140px;
        min-width: 0;
        font-size: var(--text-body-md);
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .toast-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        flex-shrink: 0;
        margin-inline-start: auto;
      }
    `,
  ],
})
export class CaToastHostComponent {
  protected readonly toast = inject(CaToastService);

  protected iconFor(v: CaToastVariant): string {
    return TOAST_ICONS[v];
  }

  protected onAction(fn?: () => void): void {
    fn?.();
    this.toast.dismiss();
  }
}

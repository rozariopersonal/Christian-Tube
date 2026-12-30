import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NativeModalDirective } from '../native-modal.directive';
import { CaButtonComponent } from '../primitives/ca-button.component';

@Component({
  selector: 'ca-dialog',
  standalone: true,
  imports: [CaButtonComponent, NativeModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <dialog appNativeModal
          class="ca-dialog-panel"
          [class.is-glass]="surface() === 'glass'"
          [attr.role]="tone() === 'danger' ? 'alertdialog' : 'dialog'"
          aria-modal="true"
          [attr.aria-label]="title()"
          [attr.aria-description]="message() || null"
          [modalDismissible]="dismissible() && !loading()"
          (modalDismiss)="cancelled.emit()"
        >
          <div class="dialog-header">
            @if (icon() || tone() === 'danger') {
              <div class="dialog-icon-badge" [class.is-danger]="tone() === 'danger'" aria-hidden="true">
                <span class="material-symbols-rounded dialog-icon">
                  {{ icon() || 'warning_amber' }}
                </span>
              </div>
            }
            <div class="dialog-header-copy">
              <h2 class="dialog-title">{{ title() }}</h2>
              @if (message()) {
                <p class="dialog-message">{{ message() }}</p>
              }
            </div>
          </div>
          <div class="dialog-body">
            <ng-content />
          </div>
          <div class="dialog-actions">
            @if (cancelLabel()) {
              <ca-button
                variant="ghost"
                [label]="cancelLabel()"
                [disabled]="loading()"
                (clicked)="cancelled.emit()"
              />
            }
            <ca-button
              [variant]="tone() === 'danger' ? 'danger' : 'filled'"
              [label]="confirmLabel()"
              [loading]="loading()"
              (clicked)="confirmed.emit()"
            />
          </div>
      </dialog>
    }
  `,
  styles: [
    `
      dialog:not([open]) { display: none; }
      dialog::backdrop { background-color: var(--barrier); }

      .ca-dialog-panel {
        position: fixed;
        inset: 0;
        margin: auto;
        width: min(440px, calc(100% - 2 * var(--space-4)));
        height: fit-content;
        max-height: 90dvh;
        overscroll-behavior: contain;
        background-color: var(--surface);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-xl);
        box-shadow: var(--shadow-4);
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .ca-dialog-panel.is-glass {
        background-color: var(--glass-bg);
        backdrop-filter: blur(var(--blur-md));
        -webkit-backdrop-filter: blur(var(--blur-md));
      }

      .ca-dialog-panel:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .dialog-header {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        min-width: 0;
      }

      .dialog-icon-badge {
        width: 44px;
        height: 44px;
        border-radius: 14px;
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .dialog-icon-badge.is-danger {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .dialog-icon {
        font-size: 24px;
      }

      .dialog-header-copy {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .dialog-title {
        margin: 0;
        color: var(--on-surface);
        font-size: var(--text-title-md);
        font-weight: 700;
        overflow-wrap: anywhere;
      }

      .dialog-message {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        line-height: 1.5;
        overflow-wrap: anywhere;
      }

      .dialog-body {
        max-height: 55dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
        min-width: 0;
      }
      .dialog-body:empty {
        display: none;
      }

      .dialog-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-2);
      }
    `,
  ],
})
export class CaDialogComponent {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly message = input<string | undefined>(undefined);
  readonly icon = input<string | undefined>(undefined);
  readonly confirmLabel = input('Confirm');
  readonly cancelLabel = input('Cancel');
  readonly tone = input<'default' | 'danger'>('default');
  readonly loading = input(false);
  readonly dismissible = input(true);
  readonly surface = input<'opaque' | 'glass'>('opaque');

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}

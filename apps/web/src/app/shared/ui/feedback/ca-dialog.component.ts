import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';

@Component({
  selector: 'ca-dialog',
  standalone: true,
  imports: [CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="ca-dialog-backdrop" (click)="onBackdrop()">
        <div
          class="ca-dialog-panel"
          [attr.role]="tone() === 'danger' ? 'alertdialog' : 'dialog'"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          @if (icon() || tone() === 'danger') {
            <span
              class="material-symbols-rounded dialog-icon"
              [class.is-danger]="tone() === 'danger'"
              aria-hidden="true"
            >
              {{ icon() || 'warning_amber' }}
            </span>
          }
          <h2 class="dialog-title">{{ title() }}</h2>
          @if (message()) {
            <p class="dialog-message">{{ message() }}</p>
          }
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
        </div>
      </div>
    }
  `,
  styles: [
    `
      .ca-dialog-backdrop {
        position: fixed;
        inset: 0;
        z-index: var(--z-modal-backdrop);
        background-color: var(--barrier);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-4);
      }

      .ca-dialog-panel {
        width: min(440px, 100%);
        background-color: var(--surface-elevated);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-4);
        padding: var(--space-6);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .dialog-icon {
        font-size: 28px;
        color: var(--accent);
      }
      .dialog-icon.is-danger {
        color: var(--error);
      }

      .dialog-title {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 600;
      }

      .dialog-message {
        margin: 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        line-height: 1.5;
      }

      .dialog-body {
        max-height: 55dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
      }
      .dialog-body:empty {
        display: none;
      }

      .dialog-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-2);
        margin-top: var(--space-2);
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

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open() && this.dismissible() && !this.loading()) {
      this.cancelled.emit();
    }
  }

  protected onBackdrop(): void {
    if (this.dismissible() && !this.loading()) {
      this.cancelled.emit();
    }
  }
}

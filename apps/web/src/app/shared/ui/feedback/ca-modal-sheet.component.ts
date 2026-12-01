import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { CaIconButtonComponent } from '../primitives/ca-icon-button.component';

@Component({
  selector: 'ca-modal-sheet',
  standalone: true,
  imports: [CaIconButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="ca-sheet-backdrop" (click)="onBackdropClick()">
        <div
          class="ca-sheet-panel"
          role="dialog"
          aria-modal="true"
          [style.max-width.px]="maxWidth()"
          (click)="$event.stopPropagation()"
        >
          @if (showHandle()) {
            <div class="sheet-handle-wrap" aria-hidden="true">
              <span class="sheet-handle"></span>
            </div>
          }

          @if (title()) {
            <header class="sheet-header">
              <div class="sheet-titles">
                <h2 class="sheet-title">{{ title() }}</h2>
                @if (subtitle()) {
                  <p class="sheet-sub">{{ subtitle() }}</p>
                }
              </div>
              <div class="sheet-header-actions">
                <ng-content select="[sheetHeaderActions]" />
                @if (dismissible()) {
                  <ca-icon-button icon="close" label="Close" size="sm" (clicked)="closed.emit()" />
                }
              </div>
            </header>
          }

          <div class="sheet-body">
            <ng-content />
          </div>

          <div class="sheet-footer">
            <ng-content select="[sheetFooter]" />
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .ca-sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: var(--z-modal-backdrop);
        background-color: var(--barrier);
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }

      .ca-sheet-panel {
        position: relative;
        z-index: var(--z-modal);
        width: 100%;
        max-height: 88dvh;
        display: flex;
        flex-direction: column;
        background-color: var(--glass-bg);
        backdrop-filter: blur(var(--blur-md));
        -webkit-backdrop-filter: blur(var(--blur-md));
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-xl) var(--radius-xl) 0 0;
        box-shadow: var(--shadow-4);
        overflow: hidden;
      }

      @media (min-width: 600px) {
        .ca-sheet-backdrop {
          align-items: center;
          padding: var(--space-6);
        }

        .ca-sheet-panel {
          max-height: 85dvh;
          background-color: var(--surface);
          backdrop-filter: none;
          border-radius: var(--radius-xl);
        }

        .sheet-handle-wrap {
          display: none;
        }
      }

      .sheet-handle-wrap {
        display: flex;
        justify-content: center;
        padding: 10px 0 4px;
      }

      .sheet-handle {
        width: 38px;
        height: 4px;
        border-radius: var(--radius-xs);
        background-color: var(--surface-border-strong);
      }

      .sheet-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-5);
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .sheet-titles {
        min-width: 0;
      }

      .sheet-title {
        margin: 0;
        font-size: var(--text-title-lg);
        font-weight: 600;
      }

      .sheet-sub {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .sheet-header-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
      }

      .sheet-body {
        padding: var(--space-4) var(--space-5);
        overflow-y: auto;
        overscroll-behavior: contain;
        flex: 1;
      }

      .sheet-footer {
        padding: var(--space-3) var(--space-5);
        border-top: var(--border-hairline) solid var(--surface-border);
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-2);
      }
      .sheet-footer:empty {
        display: none;
      }
    `,
  ],
})
export class CaModalSheetComponent {
  readonly open = input(false);
  readonly title = input<string | undefined>(undefined);
  readonly subtitle = input<string | undefined>(undefined);
  readonly showHandle = input(true);
  readonly dismissible = input(true);
  readonly maxWidth = input(640);

  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open() && this.dismissible()) {
      this.closed.emit();
    }
  }

  protected onBackdropClick(): void {
    if (this.dismissible()) {
      this.closed.emit();
    }
  }
}

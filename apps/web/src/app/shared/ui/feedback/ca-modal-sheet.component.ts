import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NativeModalDirective } from '../native-modal.directive';
import { CaIconButtonComponent } from '../primitives/ca-icon-button.component';

@Component({
  selector: 'ca-modal-sheet',
  standalone: true,
  imports: [CaIconButtonComponent, NativeModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <dialog appNativeModal
          class="ca-sheet-panel"
          [class.is-glass]="surface() === 'glass'"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title() || accessibleLabel()"
          [modalDismissible]="dismissible()"
          [style.max-width.px]="maxWidth()"
          (modalDismiss)="closed.emit()"
        >
          @if (showHandle()) {
            <div class="sheet-handle-wrap" aria-hidden="true">
              <span class="sheet-handle"></span>
            </div>
          }

          @if (title()) {
            <header class="sheet-header">
              <div class="sheet-titles">
                <h2 class="sheet-title" [class.has-icon]="!!titleIcon()">
                  @if (titleIcon()) {
                    <span class="material-symbols-rounded sheet-title-icon" aria-hidden="true">{{ titleIcon() }}</span>
                  }
                  <span>{{ title() }}</span>
                </h2>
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
          } @else if (dismissible()) {
            <header class="sheet-header no-title">
              <div class="sheet-header-actions">
                <ng-content select="[sheetHeaderActions]" />
                <ca-icon-button icon="close" label="Close" size="sm" (clicked)="closed.emit()" />
              </div>
            </header>
          }

          <div class="sheet-body">
            <ng-content />
          </div>

          <div class="sheet-footer">
            <ng-content select="[sheetFooter]" />
          </div>
        </dialog>
    }
  `,
  styles: [
    `
      dialog:not([open]) { display: none; }
      dialog::backdrop { background-color: var(--barrier); }

      .ca-sheet-panel {
        position: fixed;
        inset: auto 0 0;
        margin: 0 auto;
        height: fit-content;
        padding: 0;
        width: 100%;
        max-height: 88dvh;
        display: flex;
        flex-direction: column;
        background-color: var(--surface);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-xl) var(--radius-xl) 0 0;
        box-shadow: var(--shadow-4);
        overflow: hidden;
      }

      .ca-sheet-panel.is-glass {
        background-color: var(--glass-bg);
        backdrop-filter: blur(var(--blur-md));
        -webkit-backdrop-filter: blur(var(--blur-md));
      }

      .ca-sheet-panel:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (min-width: 600px) {
        .ca-sheet-panel {
          inset: 0;
          margin: auto;
          width: calc(100% - 2 * var(--space-6));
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
        width: 32px;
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

      .sheet-header.no-title {
        justify-content: flex-end;
        padding-block: var(--space-2);
        border-bottom: none;
      }

      .sheet-titles {
        min-width: 0;
      }

      .sheet-title {
        margin: 0;
        font-size: var(--text-title-lg);
        font-weight: 600;
        overflow-wrap: anywhere;
      }

      .sheet-title.has-icon {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .sheet-title-icon {
        font-size: 22px;
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .sheet-sub {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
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
  readonly accessibleLabel = input('Options');
  readonly title = input<string | undefined>(undefined);
  readonly titleIcon = input<string | undefined>(undefined);
  readonly subtitle = input<string | undefined>(undefined);
  readonly showHandle = input(true);
  readonly dismissible = input(true);
  readonly maxWidth = input(640);
  readonly surface = input<'opaque' | 'glass'>('opaque');

  readonly closed = output<void>();
}

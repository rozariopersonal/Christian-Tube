import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { NativeModalDirective } from './native-modal.directive';

@Component({
  selector: 'app-modal-sheet',
  standalone: true,
  imports: [NativeModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog appNativeModal class="modal-panel sheet-panel" [attr.aria-label]="title() || accessibleLabel()"
      (modalDismiss)="closed.emit()">
        @if (showHandle()) {
          <div class="drag-handle" aria-hidden="true"></div>
        }
          <div class="modal-head">
            @if (title()) {
            <h2 class="font-display">{{ title() }}</h2>
            }
            <button
              type="button"
              class="icon-btn"
              aria-label="Close"
              autofocus
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          </div>
        <ng-content />
    </dialog>
  `,
  styles: [
    `
      dialog:not([open]) {
        display: none;
      }

      dialog::backdrop {
        background-color: var(--barrier);
      }

      .sheet-panel {
        position: fixed;
        inset: auto 0 0;
        margin: 0 auto;
        height: fit-content;
        padding: 12px 18px 20px;
        gap: 12px;
      }

      @media (min-width: 600px) {
        .sheet-panel {
          inset: 0;
          margin: auto;
          width: calc(100% - 2 * var(--space-6));
        }
      }

      .drag-handle {
        width: 36px;
        height: 4px;
        border-radius: 999px;
        background-color: var(--surface-border);
        margin: 0 auto 2px;
        flex-shrink: 0;
      }

      .modal-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .modal-head h2 {
        margin: 0;
        font-size: 18px;
        line-height: 1.3;
      }
    `,
  ],
})
export class ModalSheetComponent {
  readonly title = input<string>('');
  readonly accessibleLabel = input('Options');
  readonly showHandle = input<boolean>(true);
  readonly closed = output<void>();
}

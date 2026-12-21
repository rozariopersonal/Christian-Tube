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
          <div class="modal-head" [class.no-title]="!title()">
            @if (title()) {
            <h2 class="font-display" [class.has-icon]="!!titleIcon()">
              @if (titleIcon()) {
                <span class="material-symbols-rounded modal-title-icon" aria-hidden="true">{{ titleIcon() }}</span>
              }
              <span>{{ title() }}</span>
            </h2>
            }
            <button
              type="button"
              class="icon-btn close-btn"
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
        width: 100%;
        max-width: 640px;
        max-height: 88dvh;
        height: fit-content;
        padding: var(--space-3) var(--space-5) var(--space-5);
        gap: var(--space-3);
        border-radius: var(--radius-xl) var(--radius-xl) 0 0;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .sheet-panel:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (min-width: 600px) {
        .sheet-panel {
          inset: 0;
          margin: auto;
          width: calc(100% - 2 * var(--space-6));
          max-height: 85dvh;
          border-radius: var(--radius-xl);
        }

        .drag-handle {
          display: none;
        }
      }

      .drag-handle {
        width: 38px;
        height: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-border-strong);
        margin: 0 auto 2px;
        flex-shrink: 0;
      }

      .modal-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .modal-head.no-title {
        justify-content: flex-end;
      }

      .modal-head h2 {
        margin: 0;
        flex: 1;
        min-width: 0;
        font-size: var(--text-title-lg);
        line-height: 1.3;
        overflow-wrap: anywhere;
      }

      .modal-head h2.has-icon {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .modal-title-icon {
        font-size: 22px;
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .close-btn {
        flex-shrink: 0;
      }

      .close-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (pointer: coarse) {
        .close-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }
    `,
  ],
})
export class ModalSheetComponent {
  readonly title = input<string>('');
  readonly titleIcon = input<string | undefined>(undefined);
  readonly accessibleLabel = input('Options');
  readonly showHandle = input<boolean>(true);
  readonly closed = output<void>();
}

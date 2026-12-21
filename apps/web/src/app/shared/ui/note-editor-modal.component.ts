import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NativeModalDirective } from './native-modal.directive';

@Component({
  selector: 'app-note-editor-modal',
  standalone: true,
  imports: [FormsModule, NativeModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      appNativeModal
      class="note-dialog"
      aria-labelledby="note-editor-title"
      [attr.aria-label]="title() || 'Personal note'"
      (modalDismiss)="closeModal.emit()"
    >
      <header class="note-header">
        <div class="note-title-wrap">
          <span class="material-symbols-rounded note-icon" aria-hidden="true">sticky_note_2</span>
          <div class="note-headings">
            <h2 id="note-editor-title" class="note-title">{{ title() || 'Personal Note' }}</h2>
          </div>
        </div>
        <div class="note-header-actions">
          <span class="private-pill">Private</span>
          <button
            type="button"
            class="close-btn"
            aria-label="Close"
            (click)="closeModal.emit()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      </header>

      @if (contextText()) {
        <p class="note-context">{{ contextText() }}</p>
      }

      <textarea
        class="note-textarea"
        rows="6"
        placeholder="Write your personal note..."
        aria-label="Personal note"
        [ngModel]="draft()"
        (ngModelChange)="draft.set($event)"
        (keydown)="onTextareaKeydown($event)"
        autofocus
      ></textarea>

      <footer class="note-footer">
        @if (hasExistingNote()) {
          <button
            type="button"
            class="btn btn-danger"
            (click)="deleteNote.emit()"
          >
            Delete
          </button>
        }
        <span class="spacer"></span>
        <button
          type="button"
          class="btn btn-ghost"
          (click)="closeModal.emit()"
        >
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="!draft().trim()"
          (click)="saveNote.emit(draft().trim())"
        >
          Save
        </button>
      </footer>
    </dialog>
  `,
  styles: [
    `
      dialog:not([open]) {
        display: none;
      }
      dialog::backdrop {
        background: var(--barrier);
      }

      .note-dialog {
        position: fixed;
        inset: 0;
        margin: auto;
        width: min(calc(100% - 2 * var(--space-4)), 540px);
        height: fit-content;
        overscroll-behavior: contain;
        max-height: 85dvh;
        overflow-y: auto;
        background: var(--surface);
        color: var(--on-surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        box-shadow: var(--shadow-4);
        box-sizing: border-box;
      }

      .note-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .note-title-wrap {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        flex: 1;
      }

      .note-icon {
        color: var(--accent-text);
        font-size: var(--icon-lg);
        flex-shrink: 0;
      }

      .note-headings {
        min-width: 0;
      }

      .note-title {
        margin: 0;
        font-size: var(--text-title-lg);
        font-weight: 700;
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow-wrap: anywhere;
      }

      .note-header-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        flex-shrink: 0;
      }

      .private-pill {
        flex-shrink: 0;
        font-size: var(--text-label-sm);
        font-weight: 600;
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background: var(--surface-variant);
        color: var(--on-surface-muted);
        border: var(--border-hairline) solid var(--surface-border);
      }

      .close-btn {
        width: var(--control-sm);
        height: var(--control-sm);
        border: none;
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--on-surface-muted);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .close-btn:hover {
          background: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .close-btn:active {
        background: var(--surface-variant);
      }

      .close-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .close-btn .material-symbols-rounded {
        font-size: var(--icon-md);
      }

      .note-context {
        margin: 0;
        padding: var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        font-size: var(--text-body-sm);
        font-style: italic;
        line-height: 1.4;
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow-wrap: anywhere;
      }

      .note-textarea {
        width: 100%;
        box-sizing: border-box;
        resize: vertical;
        min-height: 140px;
        padding: var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        font: inherit;
        font-size: var(--text-body-md);
        line-height: 1.5;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .note-textarea::placeholder {
        color: var(--on-surface-muted);
      }

      .note-textarea:focus-visible {
        border-color: var(--accent);
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .note-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }

      .spacer {
        flex: 1 1 0;
      }

      .btn {
        border: none;
        border-radius: var(--radius-pill);
        min-height: var(--control-sm);
        padding: var(--space-2) var(--space-4);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      .btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .btn-ghost {
        background: transparent;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .btn-ghost:hover {
          background: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .btn-ghost:active {
        background: var(--surface-variant);
      }

      .btn-primary {
        background: var(--accent);
        color: var(--on-accent);
      }

      @media (hover: hover) {
        .btn-primary:hover:not(:disabled) {
          background: var(--accent-hover);
        }
      }

      .btn-primary:active:not(:disabled) {
        background: var(--accent-pressed);
      }

      .btn-primary:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .btn-danger {
        background: var(--error-soft);
        color: var(--error);
      }

      @media (hover: hover) {
        .btn-danger:hover {
          background: color-mix(in srgb, var(--error) 20%, transparent);
        }
      }

      .btn-danger:active {
        background: color-mix(in srgb, var(--error) 28%, transparent);
      }

      @media (pointer: coarse) {
        .close-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class NoteEditorModalComponent implements OnInit {
  readonly title = input<string | null>(null);
  readonly contextText = input<string | null>(null);
  readonly initialText = input<string>('');
  readonly hasExistingNote = input<boolean>(false);

  readonly saveNote = output<string>();
  readonly deleteNote = output<void>();
  readonly closeModal = output<void>();

  readonly draft = signal('');

  ngOnInit(): void {
    this.draft.set(this.initialText());
  }

  onTextareaKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      const trimmed = this.draft().trim();
      if (trimmed) {
        event.preventDefault();
        this.saveNote.emit(trimmed);
      }
    }
  }
}

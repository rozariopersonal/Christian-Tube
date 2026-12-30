import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaModalSheetComponent } from './feedback/ca-modal-sheet.component';
import { CaButtonComponent } from './primitives/ca-button.component';

@Component({
  selector: 'app-reader-note-sheet',
  standalone: true,
  imports: [FormsModule, CaModalSheetComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" [title]="title()" (closed)="closed.emit()">
      @if (previewText().trim()) {
        <blockquote class="note-context-preview">{{ previewText() }}</blockquote>
      }
      <textarea
        class="note-textarea"
        rows="4"
        [attr.aria-label]="ariaLabel()"
        [ngModel]="draft()"
        (ngModelChange)="draft.set($event)"
        (keydown)="onKeyDown($event)"
        placeholder="Write your note..."
      ></textarea>
      <div class="note-meta">
        <span class="note-char-count" aria-live="polite">
          {{ draft().length }} {{ draft().length === 1 ? 'character' : 'characters' }}
        </span>
        <span class="note-shortcut-hint">Ctrl+Enter to save</span>
      </div>
      <div class="modal-actions">
        @if (hasExistingNote()) {
          <button
            type="button"
            class="note-delete-btn"
            aria-label="Delete note"
            (click)="deleted.emit()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">delete_outline</span>
            <span>Delete</span>
          </button>
        }
        <div class="modal-primary-actions">
          <ca-button variant="outlined" size="sm" (clicked)="closed.emit()">
            Cancel
          </ca-button>
          <ca-button
            variant="filled"
            size="sm"
            [disabled]="!canSave()"
            (clicked)="submit()"
          >
            Save Note
          </ca-button>
        </div>
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .note-context-preview {
        margin: 0;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        border-left: 3px solid var(--accent);
        font-size: 13px;
        line-height: 1.45;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .note-textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font: inherit;
        font-size: 14px;
        line-height: 1.5;
        resize: vertical;
        min-height: 104px;
      }

      .note-textarea:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-color: var(--accent);
      }

      .note-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .modal-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .modal-primary-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }

      .pill-chip {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 36px;
        padding: 0 16px;
        border-radius: var(--radius-pill);
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface);
        background: var(--surface-variant);
        border: 1px solid var(--surface-border);
        cursor: pointer;
      }

      .pill-chip.active {
        background: var(--accent-text);
        color: var(--on-accent);
        border-color: transparent;
      }

      .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .note-delete-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 40px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        font-size: 13px;
        font-weight: 600;
        color: var(--error);
        background: transparent;
        border: 1px solid var(--surface-border);
        cursor: pointer;
      }

      .note-delete-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .note-delete-btn:hover {
        border-color: var(--error);
        background-color: var(--error-soft);
      }

      .note-delete-btn:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }
    `,
  ],
})
export class ReaderNoteSheetComponent implements OnInit {
  readonly title = input('Note');
  readonly ariaLabel = input('Note');
  readonly previewText = input('');
  readonly initialText = input('');
  readonly hasExistingNote = input(false);

  readonly saved = output<string>();
  readonly deleted = output<void>();
  readonly closed = output<void>();

  readonly draft = signal('');
  readonly canSave = computed(
    () => this.draft().trim().length > 0 || this.hasExistingNote(),
  );

  ngOnInit(): void {
    this.draft.set(this.initialText());
  }

  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && this.canSave()) {
      event.preventDefault();
      this.submit();
    }
  }

  submit(): void {
    if (!this.canSave()) return;
    this.saved.emit(this.draft());
  }
}

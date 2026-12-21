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
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';

@Component({
  selector: 'app-bible-note-sheet',
  standalone: true,
  imports: [FormsModule, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet [title]="sheetTitle()" (closed)="closed.emit()">
      @if (verseText().trim()) {
        <blockquote class="verse-preview">{{ verseText() }}</blockquote>
      }

      <textarea
        class="note-textarea"
        rows="5"
        [attr.aria-label]="'Study note for ' + referenceLabel()"
        [ngModel]="draft()"
        (ngModelChange)="draft.set($event)"
        (keydown)="onKeyDown($event)"
        placeholder="Write your study note..."
      ></textarea>

      <div class="note-meta">
        <span class="char-count" aria-live="polite">
          {{ draft().length }} {{ draft().length === 1 ? 'character' : 'characters' }}
        </span>
        <span class="shortcut-hint">Ctrl+Enter to save</span>
      </div>

      @if (confirmingDelete()) {
        <div class="confirm-bar" role="alertdialog" aria-label="Delete note confirmation">
          <p class="confirm-text">Delete this note permanently?</p>
          <div class="confirm-actions">
            <button
              type="button"
              class="pill-chip"
              (click)="confirmingDelete.set(false)"
            >
              Cancel
            </button>
            <button
              type="button"
              class="pill-chip danger"
              (click)="confirmDelete()"
            >
              Delete Note
            </button>
          </div>
        </div>
      }

      <div class="modal-actions">
        @if (hasExistingNote() && !confirmingDelete()) {
          <button
            type="button"
            class="delete-btn"
            aria-label="Delete note"
            (click)="confirmingDelete.set(true)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">delete_outline</span>
            <span>Delete</span>
          </button>
        }
        <div class="primary-actions">
          <button type="button" class="pill-chip" (click)="closed.emit()">
            Cancel
          </button>
          <button
            type="button"
            class="pill-chip active"
            [disabled]="!canSave()"
            (click)="save()"
          >
            {{ hasExistingNote() ? 'Update Note' : 'Save Note' }}
          </button>
        </div>
      </div>
    </app-modal-sheet>
  `,
  styles: [
    `
      .verse-preview {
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
        padding: 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 14px;
        line-height: 1.5;
        resize: vertical;
        min-height: 112px;
      }

      .note-textarea::placeholder {
        color: var(--on-surface-muted);
      }

      .note-textarea:focus-visible {
        outline: 2px solid var(--accent);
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

      .confirm-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--error);
      }

      .confirm-text {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface);
      }

      .confirm-actions {
        display: flex;
        gap: 6px;
      }

      .pill-chip.danger {
        background-color: var(--error);
        color: var(--on-error);
        border-color: transparent;
      }

      .modal-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .primary-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }

      .delete-btn {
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
      }

      .delete-btn .material-symbols-rounded {
        font-size: 18px;
      }

      @media (hover: hover) {
        .delete-btn:hover {
          border-color: var(--error);
          background-color: var(--error-soft);
        }

        .pill-chip:not(:disabled):hover {
          border-color: var(--accent);
        }
      }

      .delete-btn:active {
        background-color: var(--error-soft);
        border-color: var(--error);
      }

      .pill-chip:not(:disabled):active {
        opacity: 0.85;
      }

      .pill-chip {
        min-height: 40px;
      }

      .delete-btn:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      button:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      @media (pointer: coarse) {
        .delete-btn,
        .pill-chip {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleNoteSheetComponent implements OnInit {
  readonly referenceLabel = input.required<string>();
  readonly initialNote = input<string>('');
  readonly verseText = input<string>('');
  readonly saved = output<string>();
  readonly deleted = output<void>();
  readonly closed = output<void>();

  readonly draft = signal<string>('');
  readonly confirmingDelete = signal<boolean>(false);

  readonly sheetTitle = computed(() => `Note · ${this.referenceLabel()}`);
  readonly hasExistingNote = computed(() => this.initialNote().trim().length > 0);
  readonly canSave = computed(
    () => this.draft().trim().length > 0 || this.hasExistingNote(),
  );

  ngOnInit(): void {
    this.draft.set(this.initialNote());
  }

  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && this.canSave()) {
      event.preventDefault();
      this.save();
    }
  }

  save(): void {
    if (!this.canSave()) return;
    this.saved.emit(this.draft());
  }

  confirmDelete(): void {
    this.confirmingDelete.set(false);
    this.deleted.emit();
    this.saved.emit('');
  }
}

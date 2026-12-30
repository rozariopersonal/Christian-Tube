import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaModalSheetComponent } from './feedback/ca-modal-sheet.component';
import { CaButtonComponent } from './primitives/ca-button.component';

@Component({
  selector: 'app-note-editor-modal',
  standalone: true,
  imports: [FormsModule, CaModalSheetComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet
      [open]="true"
      [title]="title() || 'Personal Note'"
      [accessibleLabel]="title() || 'Personal note'"
      (closed)="closeModal.emit()"
    >
      <div class="note-body">
        <div class="note-meta-row">
          <span class="material-symbols-rounded note-icon" aria-hidden="true">sticky_note_2</span>
          <span class="private-pill">Private</span>
        </div>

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
      </div>

      <footer sheetFooter class="note-footer">
        @if (hasExistingNote()) {
          <ca-button
            variant="danger"
            size="sm"
            (clicked)="deleteNote.emit()"
          >
            Delete
          </ca-button>
        }
        <span class="spacer"></span>
        <ca-button
          variant="ghost"
          size="sm"
          (clicked)="closeModal.emit()"
        >
          Cancel
        </ca-button>
        <ca-button
          variant="filled"
          size="sm"
          [disabled]="!draft().trim()"
          (clicked)="saveNote.emit(draft().trim())"
        >
          Save
        </ca-button>
      </footer>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .note-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .note-meta-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .note-icon {
        color: var(--accent-text);
        font-size: var(--icon-md);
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

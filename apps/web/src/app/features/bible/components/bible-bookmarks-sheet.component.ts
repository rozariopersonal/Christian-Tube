import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { canonicalBookName } from '../../books/services/scripture-ref-parser.service';
import { BibleBookmark } from '../models/bible.model';
import { BibleService } from '../services/bible.service';

export type BibleAnnotationsTab = 'bookmarks' | 'notes';

export interface BibleNoteEntry {
  key: string;
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
}

@Component({
  selector: 'app-bible-bookmarks-sheet',
  standalone: true,
  imports: [FormsModule, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet [title]="sheetTitle()" (closed)="closed.emit()">
      <div class="sheet-tabs" role="tablist" aria-label="Saved Bible annotations">
        <button
          type="button"
          role="tab"
          id="tab-bookmarks"
          class="tab-btn"
          [class.active]="activeTab() === 'bookmarks'"
          [attr.aria-selected]="activeTab() === 'bookmarks'"
          aria-controls="panel-bookmarks"
          (click)="switchTab('bookmarks')"
        >
          <span class="material-symbols-rounded" aria-hidden="true">bookmarks</span>
          <span>Bookmarks</span>
          <span class="count-pill">{{ bookmarks().length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notes"
          class="tab-btn"
          [class.active]="activeTab() === 'notes'"
          [attr.aria-selected]="activeTab() === 'notes'"
          aria-controls="panel-notes"
          (click)="switchTab('notes')"
        >
          <span class="material-symbols-rounded" aria-hidden="true">edit_note</span>
          <span>Notes</span>
          <span class="count-pill">{{ noteEntries().length }}</span>
        </button>
      </div>

      @if (activeTab() === 'bookmarks') {
        <div role="tabpanel" id="panel-bookmarks" aria-labelledby="tab-bookmarks" class="tab-panel">
          @if (bookmarks().length > 0) {
            <div class="toolbar-row">
              <div class="filter-box">
                <span class="material-symbols-rounded filter-icon" aria-hidden="true">search</span>
                <input
                  type="search"
                  class="filter-input"
                  placeholder="Filter bookmarks..."
                  aria-label="Filter bookmarks"
                  [ngModel]="filterQuery()"
                  (ngModelChange)="filterQuery.set($event)"
                />
                @if (filterQuery()) {
                  <button
                    type="button"
                    class="clear-filter-btn"
                    aria-label="Clear filter"
                    (click)="filterQuery.set('')"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                }
              </div>
              <button
                type="button"
                class="clear-all-btn"
                aria-label="Clear all bookmarks"
                (click)="confirmingClearAll.set(true)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">delete_sweep</span>
                <span>Clear all</span>
              </button>
            </div>
          }

          @if (confirmingClearAll()) {
            <div class="confirm-bar" role="alertdialog" aria-label="Clear all bookmarks confirmation">
              <p class="confirm-text">Remove all {{ bookmarks().length }} saved bookmarks?</p>
              <div class="confirm-actions">
                <button
                  type="button"
                  class="pill-chip"
                  (click)="confirmingClearAll.set(false)"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="pill-chip danger"
                  (click)="confirmClearAllBookmarks()"
                >
                  Clear All
                </button>
              </div>
            </div>
          }

          @if (statusMessage()) {
            <p class="toast-msg" role="status">{{ statusMessage() }}</p>
          }

          @if (bookmarks().length === 0) {
            <div class="empty-state" role="status">
              <span class="material-symbols-rounded empty-icon" aria-hidden="true">bookmark_border</span>
              <p class="empty-title">No bookmarks yet</p>
              <p class="empty-desc">
                Select one or more verses and tap the bookmark icon to save them here.
              </p>
            </div>
          } @else if (filteredBookmarks().length === 0) {
            <div class="empty-state" role="status">
              <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
              <p class="empty-title">No matching bookmarks</p>
              <p class="empty-desc">No bookmarks match "{{ filterQuery().trim() }}".</p>
              <button type="button" class="pill-chip" (click)="filterQuery.set('')">
                Clear filter
              </button>
            </div>
          } @else {
            <div class="ref-list" role="list" aria-label="Saved bookmarks">
              @for (bm of filteredBookmarks(); track bm.key) {
                <div class="ref-row" role="listitem">
                  <button
                    type="button"
                    class="row-main"
                    [attr.aria-label]="'Jump to ' + bm.bookName + ' ' + bm.chapter + ':' + bm.verse"
                    (click)="jumpTo.emit({ bookNumber: bm.bookNumber, chapter: bm.chapter, verse: bm.verse })"
                  >
                    <strong class="row-ref">{{ bm.bookName }} {{ bm.chapter }}:{{ bm.verse }}</strong>
                    <p class="row-text">{{ bm.text }}</p>
                  </button>

                  @if (pendingDeleteKey() === bm.key) {
                    <div class="inline-confirm" role="group" aria-label="Confirm bookmark removal">
                      <button
                        type="button"
                        class="mini-btn danger"
                        [attr.aria-label]="'Confirm remove ' + bm.bookName + ' ' + bm.chapter + ':' + bm.verse"
                        (click)="confirmRemoveBookmark(bm)"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        class="mini-btn"
                        (click)="pendingDeleteKey.set(null)"
                      >
                        Cancel
                      </button>
                    </div>
                  } @else {
                    <button
                      type="button"
                      class="icon-action-btn"
                      [attr.aria-label]="'Remove bookmark ' + bm.bookName + ' ' + bm.chapter + ':' + bm.verse"
                      title="Remove bookmark"
                      (click)="pendingDeleteKey.set(bm.key)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">delete_outline</span>
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      } @else {
        <div role="tabpanel" id="panel-notes" aria-labelledby="tab-notes" class="tab-panel">
          @if (noteEntries().length > 0) {
            <div class="toolbar-row">
              <div class="filter-box">
                <span class="material-symbols-rounded filter-icon" aria-hidden="true">search</span>
                <input
                  type="search"
                  class="filter-input"
                  placeholder="Filter notes..."
                  aria-label="Filter notes"
                  [ngModel]="filterQuery()"
                  (ngModelChange)="filterQuery.set($event)"
                />
                @if (filterQuery()) {
                  <button
                    type="button"
                    class="clear-filter-btn"
                    aria-label="Clear filter"
                    (click)="filterQuery.set('')"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                }
              </div>
            </div>
          }

          @if (statusMessage()) {
            <p class="toast-msg" role="status">{{ statusMessage() }}</p>
          }

          @if (noteEntries().length === 0) {
            <div class="empty-state" role="status">
              <span class="material-symbols-rounded empty-icon" aria-hidden="true">edit_note</span>
              <p class="empty-title">No notes yet</p>
              <p class="empty-desc">
                Select any verse and tap the note icon to write and save study notes.
              </p>
            </div>
          } @else if (filteredNotes().length === 0) {
            <div class="empty-state" role="status">
              <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
              <p class="empty-title">No matching notes</p>
              <p class="empty-desc">No notes match "{{ filterQuery().trim() }}".</p>
              <button type="button" class="pill-chip" (click)="filterQuery.set('')">
                Clear filter
              </button>
            </div>
          } @else {
            <div class="ref-list" role="list" aria-label="Saved notes">
              @for (note of filteredNotes(); track note.key) {
                <div class="ref-row" role="listitem">
                  <button
                    type="button"
                    class="row-main"
                    [attr.aria-label]="'Jump to note at ' + note.reference"
                    (click)="jumpTo.emit({ bookNumber: note.bookNumber, chapter: note.chapter, verse: note.verse })"
                  >
                    <strong class="row-ref">{{ note.reference }}</strong>
                    <p class="row-text">{{ note.text }}</p>
                  </button>

                  @if (pendingDeleteKey() === 'note:' + note.key) {
                    <div class="inline-confirm" role="group" aria-label="Confirm note deletion">
                      <button
                        type="button"
                        class="mini-btn danger"
                        [attr.aria-label]="'Confirm delete note ' + note.reference"
                        (click)="confirmRemoveNote(note)"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        class="mini-btn"
                        (click)="pendingDeleteKey.set(null)"
                      >
                        Cancel
                      </button>
                    </div>
                  } @else {
                    <button
                      type="button"
                      class="icon-action-btn"
                      [attr.aria-label]="'Delete note ' + note.reference"
                      title="Delete note"
                      (click)="pendingDeleteKey.set('note:' + note.key)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">delete_outline</span>
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      }
    </app-modal-sheet>
  `,
  styles: [
    `
      .sheet-tabs {
        display: flex;
        gap: 6px;
        padding: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .tab-btn {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 40px;
        padding: 6px 12px;
        border-radius: var(--radius-pill);
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface-muted);
        background: transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .tab-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .tab-btn.active {
        background-color: var(--surface);
        color: var(--on-surface);
        border: 1px solid var(--surface-border);
      }

      .tab-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .count-pill {
        font-size: 11px;
        font-weight: 700;
        padding: 1px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .tab-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .toolbar-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .filter-box {
        flex: 1 1 180px;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        height: 40px;
        padding: 0 10px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .filter-box:focus-within {
        border-color: var(--accent);
      }

      .filter-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .filter-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: 13px;
      }

      .filter-input::placeholder {
        color: var(--on-surface-muted);
      }

      .clear-filter-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .clear-filter-btn .material-symbols-rounded {
        font-size: 16px;
      }

      @media (hover: hover) {
        .clear-filter-btn:hover {
          background-color: var(--surface);
          color: var(--on-surface);
        }
      }

      .clear-filter-btn:active {
        background-color: var(--surface-hover);
      }

      .clear-all-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 40px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        font-size: 12px;
        font-weight: 600;
        color: var(--error);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        white-space: nowrap;
        flex-shrink: 0;
      }

      .clear-all-btn .material-symbols-rounded {
        font-size: 18px;
      }

      @media (hover: hover) {
        .clear-all-btn:hover {
          border-color: var(--error);
          background-color: var(--error-soft);
        }
      }

      .clear-all-btn:active {
        background-color: var(--error-soft);
      }

      .tab-btn:active,
      .row-main:active,
      .mini-btn:active,
      .pill-chip:active {
        opacity: 0.85;
      }

      .clear-all-btn:focus-visible,
      .icon-action-btn:focus-visible,
      .row-main:focus-visible,
      .mini-btn:focus-visible,
      .clear-filter-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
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

      .pill-chip.danger,
      .mini-btn.danger {
        background-color: var(--error);
        color: var(--on-error);
        border-color: transparent;
      }

      .toast-msg {
        margin: 0;
        padding: 6px 12px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 12px;
        font-weight: 600;
        text-align: center;
      }

      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        padding: 28px 16px;
        gap: 8px;
      }

      .empty-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .empty-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .empty-desc {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        max-width: 300px;
        line-height: 1.45;
      }

      .ref-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 55dvh;
        overflow-y: auto;
      }

      .ref-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px 8px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ref-row:hover {
          border-color: var(--accent);
        }
      }

      .row-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        text-align: left;
        background: transparent;
        border: none;
        padding: 2px 0;
        color: var(--on-surface);
      }

      .row-ref {
        font-size: 13px;
        font-weight: 700;
        color: var(--accent-text);
      }

      .row-text {
        margin: 3px 0 0;
        font-size: 13px;
        line-height: 1.45;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
      }

      .icon-action-btn {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        color: var(--on-surface-muted);
        background: transparent;
      }

      @media (hover: hover) {
        .icon-action-btn:hover {
          background-color: var(--error-soft);
          color: var(--error);
        }
      }

      .icon-action-btn:active {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .inline-confirm {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .mini-btn {
        min-height: 36px;
        padding: 0 10px;
        border-radius: var(--radius-pill);
        font-size: 12px;
        font-weight: 600;
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface);
      }

      @media (pointer: coarse) {
        .tab-btn,
        .clear-all-btn,
        .icon-action-btn,
        .mini-btn,
        .pill-chip {
          min-height: var(--touch-min);
        }

        .icon-action-btn,
        .clear-filter-btn {
          min-width: var(--touch-min);
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleBookmarksSheetComponent {
  private readonly bible = inject(BibleService, { optional: true });

  readonly bookmarks = input.required<BibleBookmark[]>();
  readonly notes = input<Record<string, string> | null>(null);
  readonly initialTab = input<BibleAnnotationsTab>('bookmarks');

  readonly jumpTo = output<{ bookNumber: number; chapter: number; verse?: number }>();
  readonly removed = output<BibleBookmark>();
  readonly clearedAll = output<void>();
  readonly noteRemoved = output<string>();
  readonly closed = output<void>();

  readonly activeTab = signal<BibleAnnotationsTab>('bookmarks');
  readonly filterQuery = signal<string>('');
  readonly pendingDeleteKey = signal<string | null>(null);
  readonly confirmingClearAll = signal<boolean>(false);
  readonly statusMessage = signal<string>('');

  readonly sheetTitle = computed(() =>
    this.activeTab() === 'notes' ? 'Notes' : 'Bookmarks',
  );

  readonly noteEntries = computed<BibleNoteEntry[]>(() => {
    const source = this.notes() ?? this.bible?.notes() ?? {};
    const books = this.bible?.books() ?? [];
    const entries: BibleNoteEntry[] = [];
    for (const [key, rawText] of Object.entries(source)) {
      const text = rawText?.trim();
      if (!text) continue;
      const parts = key.split(':').map((p) => Number.parseInt(p, 10));
      if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n <= 0)) {
        continue;
      }
      const [bookNumber, chapter, verse] = parts;
      const bookName =
        books.find((b) => b.bookNumber === bookNumber)?.name ??
        canonicalBookName(bookNumber) ??
        `Book ${bookNumber}`;
      entries.push({
        key,
        bookNumber,
        bookName,
        chapter,
        verse,
        reference: `${bookName} ${chapter}:${verse}`,
        text,
      });
    }
    return entries.sort(
      (a, b) =>
        a.bookNumber - b.bookNumber ||
        a.chapter - b.chapter ||
        a.verse - b.verse,
    );
  });

  readonly filteredBookmarks = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    const list = this.bookmarks();
    if (!q) return list;
    return list.filter((bm) => {
      const ref = `${bm.bookName} ${bm.chapter}:${bm.verse}`.toLowerCase();
      return ref.includes(q) || bm.text.toLowerCase().includes(q);
    });
  });

  readonly filteredNotes = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    const list = this.noteEntries();
    if (!q) return list;
    return list.filter(
      (note) =>
        note.reference.toLowerCase().includes(q) ||
        note.text.toLowerCase().includes(q),
    );
  });

  constructor() {
    queueMicrotask(() => {
      const seed = this.initialTab();
      if (seed !== 'bookmarks') this.activeTab.set(seed);
    });
  }

  switchTab(tab: BibleAnnotationsTab): void {
    if (tab === this.activeTab()) return;
    this.activeTab.set(tab);
    this.filterQuery.set('');
    this.pendingDeleteKey.set(null);
    this.confirmingClearAll.set(false);
    this.statusMessage.set('');
  }

  confirmRemoveBookmark(bm: BibleBookmark): void {
    this.pendingDeleteKey.set(null);
    this.removed.emit(bm);
    if (this.bible?.bookmarks().some((b) => b.key === bm.key)) {
      this.bible.toggleBookmark(
        { verse: bm.verse, text: bm.text },
        { bookNumber: bm.bookNumber, bookName: bm.bookName, chapter: bm.chapter },
      );
    }
    this.statusMessage.set('Bookmark removed');
  }

  confirmClearAllBookmarks(): void {
    this.confirmingClearAll.set(false);
    const snapshot = [...this.bookmarks()];
    this.clearedAll.emit();
    if (this.bible) {
      for (const bm of snapshot) {
        if (this.bible.bookmarks().some((b) => b.key === bm.key)) {
          this.bible.toggleBookmark(
            { verse: bm.verse, text: bm.text },
            { bookNumber: bm.bookNumber, bookName: bm.bookName, chapter: bm.chapter },
          );
        }
      }
    }
    this.statusMessage.set('All bookmarks cleared');
  }

  confirmRemoveNote(note: BibleNoteEntry): void {
    this.pendingDeleteKey.set(null);
    this.noteRemoved.emit(note.key);
    this.bible?.saveNote(note.verse, '', {
      bookNumber: note.bookNumber,
      bookName: note.bookName,
      chapter: note.chapter,
    });
    this.statusMessage.set('Note deleted');
  }
}

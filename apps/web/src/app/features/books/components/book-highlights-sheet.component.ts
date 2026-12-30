import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import {
  BookBookmark,
  BookHighlight,
  TextHighlightRange,
} from '../services/book-highlights.service';

export type BookTextRangeItem = TextHighlightRange & { chapterIndex: number };

interface UnifiedHighlightEntry {
  kind: 'paragraph' | 'range';
  id: string;
  chapterIndex: number;
  line: number;
  color: string;
  text: string;
  note?: string;
  paragraph?: BookHighlight;
  range?: BookTextRangeItem;
}

@Component({
  selector: 'app-book-highlights-sheet',
  standalone: true,
  imports: [FormsModule, CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Notebook" (closed)="closed.emit()">
      <div class="nb-tabs" role="tablist" aria-label="Book notebook sections">
        <button
          type="button"
          role="tab"
          id="nb-tab-highlights"
          class="nb-tab"
          [class.active]="tab() === 'highlights'"
          [attr.aria-selected]="tab() === 'highlights'"
          [attr.tabindex]="tab() === 'highlights' ? 0 : -1"
          aria-controls="nb-panel-highlights"
          (click)="switchTab('highlights')"
          (keydown)="onTabKeydown($event)"
        >
          Highlights & Notes ({{ unifiedHighlights().length }})
        </button>
        <button
          type="button"
          role="tab"
          id="nb-tab-bookmarks"
          class="nb-tab"
          [class.active]="tab() === 'bookmarks'"
          [attr.aria-selected]="tab() === 'bookmarks'"
          [attr.tabindex]="tab() === 'bookmarks' ? 0 : -1"
          aria-controls="nb-panel-bookmarks"
          (click)="switchTab('bookmarks')"
          (keydown)="onTabKeydown($event)"
        >
          Bookmarks ({{ bookmarks().length }})
        </button>
      </div>

      @if (tab() === 'highlights') {
        <div
          role="tabpanel"
          id="nb-panel-highlights"
          aria-labelledby="nb-tab-highlights"
          class="nb-panel"
        >
          @if (unifiedHighlights().length > 0) {
            <div class="filter-box">
              <span class="material-symbols-rounded filter-icon" aria-hidden="true">search</span>
              <input
                type="search"
                class="filter-input"
                placeholder="Filter highlights & notes..."
                aria-label="Filter highlights and notes"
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
          }

          @if (unifiedHighlights().length === 0) {
            <p class="empty-msg" role="status">
              No highlights yet. Select text or tap any paragraph to highlight or add a note.
            </p>
          } @else if (filteredHighlights().length === 0) {
            <p class="empty-msg" role="status">No highlights match "{{ filterQuery().trim() }}".</p>
          } @else {
            <div class="hl-list">
              @for (entry of filteredHighlights(); track entry.id) {
                <div class="hl-row">
                  <button
                    type="button"
                    class="hl-body"
                    (click)="jumpTo.emit({ chapter: entry.chapterIndex, line: entry.line })"
                  >
                    <span class="hl-meta">
                      <span
                        class="hl-dot"
                        [style.background-color]="entry.color"
                        aria-hidden="true"
                      ></span>
                      Chapter {{ entry.chapterIndex }}
                      @if (entry.kind === 'range') {
                        <span class="hl-badge">Inline</span>
                      }
                    </span>
                    <p class="hl-text">{{ entry.text }}</p>
                    @if (entry.note) {
                      <p class="hl-note">{{ entry.note }}</p>
                    }
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-target"
                    aria-label="Remove highlight"
                    title="Remove highlight"
                    (click)="deleteEntry(entry)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">delete</span>
                  </button>
                </div>
              }
            </div>
          }
        </div>
      } @else {
        <div
          role="tabpanel"
          id="nb-panel-bookmarks"
          aria-labelledby="nb-tab-bookmarks"
          class="nb-panel"
        >
          @if (bookmarks().length > 0) {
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
          }

          @if (bookmarks().length === 0) {
            <p class="empty-msg" role="status">
              No bookmarks yet. Tap the bookmark icon in the top bar.
            </p>
          } @else if (filteredBookmarks().length === 0) {
            <p class="empty-msg" role="status">No bookmarks match "{{ filterQuery().trim() }}".</p>
          } @else {
            <div class="hl-list">
              @for (bm of filteredBookmarks(); track bm.key) {
                <div class="hl-row">
                  <button
                    type="button"
                    class="hl-body"
                    (click)="jumpTo.emit({ chapter: bm.chapterIndex, line: 0 })"
                  >
                    <span class="hl-meta">Chapter {{ bm.chapterIndex }}</span>
                    <p class="hl-text">{{ bm.chapterTitle || 'Chapter ' + bm.chapterIndex }}</p>
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-target"
                    aria-label="Remove bookmark"
                    title="Remove bookmark"
                    (click)="bookmarkRemoved.emit(bm)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">delete</span>
                  </button>
                </div>
              }
            </div>
          }
        </div>
      }
    </ca-modal-sheet>
  `,
  styles: [
    `
      .nb-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        border-bottom: 1px solid var(--surface-border);
      }

      .nb-tab {
        min-height: var(--touch-desktop);
        padding: 10px 6px;
        font-size: 13px;
        font-weight: 700;
        color: var(--on-surface-muted);
        border-bottom: 2px solid transparent;
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .nb-tab:hover:not(.active) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }
      }

      .nb-tab:active {
        background-color: var(--surface-variant);
      }

      .nb-tab:focus-visible,
      .clear-filter-btn:focus-visible,
      .hl-body:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .nb-tab.active {
        color: var(--accent-text);
        border-bottom-color: var(--accent);
      }

      .nb-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 10px;
      }

      .filter-box {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 10px;
        min-height: 36px;
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .filter-box:focus-within {
        border-color: var(--accent);
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .filter-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .filter-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--on-surface);
        font-size: 13px;
        outline: none;
      }

      .clear-filter-btn {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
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

      .empty-msg {
        padding: 24px 0;
        text-align: center;
        color: var(--on-surface-muted);
      }

      .hl-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 55dvh;
        overflow-y: auto;
      }

      .hl-body {
        flex: 1;
        min-width: 0;
        text-align: left;
        border-radius: var(--radius-sm);
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .hl-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .hl-row:hover {
          border-color: var(--surface-border-strong);
        }
      }

      .hl-body:active {
        opacity: 0.78;
      }

      .hl-meta {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 700;
        color: var(--on-surface-muted);
      }

      .hl-dot {
        width: 10px;
        height: 10px;
        border-radius: var(--radius-pill);
      }

      .hl-badge {
        padding: 1px 6px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }

      .hl-text {
        margin: 4px 0 0;
        font-size: 13px;
        line-height: 1.45;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .hl-note {
        margin: 6px 0 0;
        padding: 6px 8px;
        border-left: 2px solid var(--accent);
        background-color: var(--accent-soft);
        border-radius: var(--radius-xs);
        font-size: 12px;
        color: var(--on-surface);
      }

      @media (pointer: coarse) {
        .nb-tab {
          min-height: var(--touch-min);
        }

        .filter-box {
          min-height: var(--touch-min);
        }

        .clear-filter-btn {
          width: var(--control-md);
          height: var(--control-md);
        }

        .hl-body {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BookHighlightsSheetComponent {
  readonly highlights = input.required<BookHighlight[]>();
  readonly textRanges = input<BookTextRangeItem[]>([]);
  readonly bookmarks = input<BookBookmark[]>([]);
  readonly jumpTo = output<{ chapter: number; line: number }>();
  readonly removed = output<BookHighlight>();
  readonly rangeRemoved = output<BookTextRangeItem>();
  readonly bookmarkRemoved = output<BookBookmark>();
  readonly closed = output<void>();

  readonly tab = signal<'highlights' | 'bookmarks'>('highlights');
  readonly filterQuery = signal('');

  readonly unifiedHighlights = computed<UnifiedHighlightEntry[]>(() => {
    const items: UnifiedHighlightEntry[] = [
      ...this.highlights().map((h) => ({
        kind: 'paragraph' as const,
        id: `para:${h.key}`,
        chapterIndex: h.chapterIndex,
        line: h.line,
        color: h.color,
        text: h.text,
        note: h.note,
        paragraph: h,
      })),
      ...this.textRanges().map((r) => ({
        kind: 'range' as const,
        id: `range:${r.id}`,
        chapterIndex: r.chapterIndex,
        line: r.line,
        color: r.color,
        text: r.text,
        note: r.note,
        range: r,
      })),
    ];
    return items.sort((a, b) =>
      a.chapterIndex !== b.chapterIndex
        ? a.chapterIndex - b.chapterIndex
        : a.line - b.line,
    );
  });

  readonly filteredHighlights = computed<UnifiedHighlightEntry[]>(() => {
    const q = this.filterQuery().trim().toLowerCase();
    if (!q) return this.unifiedHighlights();
    return this.unifiedHighlights().filter(
      (entry) =>
        entry.text.toLowerCase().includes(q) ||
        (entry.note ?? '').toLowerCase().includes(q) ||
        `chapter ${entry.chapterIndex}`.includes(q),
    );
  });

  readonly filteredBookmarks = computed<BookBookmark[]>(() => {
    const q = this.filterQuery().trim().toLowerCase();
    if (!q) return this.bookmarks();
    return this.bookmarks().filter(
      (bm) =>
        bm.chapterTitle.toLowerCase().includes(q) ||
        `chapter ${bm.chapterIndex}`.includes(q),
    );
  });

  switchTab(next: 'highlights' | 'bookmarks'): void {
    this.tab.set(next);
    this.filterQuery.set('');
  }

  onTabKeydown(event: KeyboardEvent): void {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const next: 'highlights' | 'bookmarks' =
      event.key === 'Home'
        ? 'highlights'
        : event.key === 'End'
          ? 'bookmarks'
          : this.tab() === 'highlights'
            ? 'bookmarks'
            : 'highlights';
    this.switchTab(next);
    const id = next === 'highlights' ? 'nb-tab-highlights' : 'nb-tab-bookmarks';
    queueMicrotask(() => {
      document.getElementById(id)?.focus();
    });
  }

  deleteEntry(entry: UnifiedHighlightEntry): void {
    if (entry.kind === 'paragraph' && entry.paragraph) {
      this.removed.emit(entry.paragraph);
    } else if (entry.kind === 'range' && entry.range) {
      this.rangeRemoved.emit(entry.range);
    }
  }
}

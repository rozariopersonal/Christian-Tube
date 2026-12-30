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
import { BookTocChapter, BookTocSubtitle } from '../models/book.model';

export interface TocSubtitleTarget {
  chapter: number;
  page?: number;
  line?: number;
}

@Component({
  selector: 'app-book-toc-sheet',
  standalone: true,
  imports: [FormsModule, CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Table of Contents" (closed)="closed.emit()">
      <div class="sheet-search">
        <span class="material-symbols-rounded" aria-hidden="true">search</span>
        <input
          type="search"
          placeholder="Filter chapters..."
          aria-label="Filter chapters"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
        />
      </div>

      <div class="toc-list">
        @if (filteredChapters().length === 0) {
          <p class="empty-msg" role="status">
            @if (search().trim()) {
              No chapters match "{{ search().trim() }}".
            } @else {
              No chapters available.
            }
          </p>
        }
        @for (ch of filteredChapters(); track ch.chapterIndex) {
          @let active = ch.chapterIndex === currentChapter();
          @let hasSubs = (ch.subtitles?.length ?? 0) > 0;
          @let expanded = isExpanded(ch.chapterIndex);
          <div class="toc-group">
            <div class="toc-row-wrap" [class.active]="active">
              <button
                type="button"
                class="toc-row"
                [class.active]="active"
                [attr.aria-current]="active ? 'true' : null"
                (click)="chapterSelected.emit(ch.chapterIndex)"
              >
                <span class="toc-idx">{{ ch.chapterIndex }}</span>
                <span class="toc-title">{{ ch.title }}</span>
                @if (ch.startPage) {
                  <span class="toc-pages">
                    p. {{ ch.startPage }}{{ ch.endPage && ch.endPage > ch.startPage ? '–' + ch.endPage : '' }}
                  </span>
                }
              </button>
              @if (hasSubs) {
                <button
                  type="button"
                  class="toc-expand-btn"
                  [attr.aria-expanded]="expanded"
                  [attr.aria-label]="expanded ? 'Collapse subsections' : 'Expand subsections'"
                  (click)="toggleChapter(ch.chapterIndex, $event)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">
                    {{ expanded ? 'expand_less' : 'expand_more' }}
                  </span>
                </button>
              }
            </div>
            @if (hasSubs && expanded) {
              <div class="toc-sublist">
                @for (sub of matchingSubtitles(ch); track sub.title + ':' + sub.pageNumber + ':' + sub.lineNumber) {
                  <button
                    type="button"
                    class="toc-sub-row"
                    (click)="selectSubtitle(ch.chapterIndex, sub)"
                  >
                    <span class="toc-sub-title">{{ sub.title }}</span>
                    @if (sub.pageNumber) {
                      <span class="toc-pages">p. {{ sub.pageNumber }}</span>
                    }
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .sheet-search {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .sheet-search:focus-within {
        border-color: var(--accent);
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .sheet-search input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
        min-width: 0;
        color: var(--on-surface);
      }

      .empty-msg {
        padding: 24px 0;
        text-align: center;
        color: var(--on-surface-muted);
      }

      .toc-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 58dvh;
        overflow-y: auto;
      }

      .toc-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .toc-row-wrap {
        display: flex;
        align-items: center;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .toc-row-wrap:not(.active):hover {
          border-color: var(--surface-border-strong);
          background-color: var(--surface-hover);
        }
      }

      .toc-row-wrap.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .toc-row {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        text-align: left;
        font-size: 14px;
        border-radius: var(--radius-md);
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .toc-row:active {
        opacity: 0.78;
      }

      .toc-row:focus-visible,
      .toc-expand-btn:focus-visible,
      .toc-sub-row:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .toc-row.active {
        color: var(--accent-text);
        font-weight: 600;
      }

      .toc-expand-btn {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        margin-right: 4px;
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .toc-expand-btn:hover {
          background-color: var(--surface);
          color: var(--on-surface);
        }
      }

      .toc-expand-btn:active {
        background-color: var(--surface-hover);
      }

      .toc-sublist {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding-left: 28px;
      }

      .toc-sub-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 10px;
        border-radius: var(--radius-sm);
        text-align: left;
        font-size: 13px;
        color: var(--on-surface-muted);
        border-left: 2px solid var(--surface-border);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .toc-sub-row:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
          border-left-color: var(--accent);
        }
      }

      .toc-sub-row:active {
        background-color: var(--surface-hover);
      }

      .toc-sub-title {
        flex: 1;
        min-width: 0;
        line-height: 1.35;
      }

      .toc-idx {
        width: 26px;
        height: 26px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        display: grid;
        place-items: center;
        font-size: 12px;
        font-weight: 700;
        flex-shrink: 0;
      }

      .toc-title {
        flex: 1;
        min-width: 0;
        line-height: 1.35;
      }

      .toc-pages {
        font-size: 11px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        flex-shrink: 0;
      }

      @media (pointer: coarse) {
        .sheet-search {
          height: var(--touch-min);
        }

        .toc-row {
          min-height: var(--touch-min);
        }

        .toc-expand-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .toc-sub-row {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BookTocSheetComponent {
  readonly chapters = input.required<BookTocChapter[]>();
  readonly currentChapter = input.required<number>();
  readonly chapterSelected = output<number>();
  readonly subtitleSelected = output<TocSubtitleTarget>();
  readonly closed = output<void>();

  readonly search = signal<string>('');
  readonly expandedSet = signal<ReadonlySet<number>>(new Set());
  readonly collapsedSet = signal<ReadonlySet<number>>(new Set());

  readonly filteredChapters = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.chapters();
    return this.chapters().filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        String(c.chapterIndex).includes(q) ||
        (c.subtitles ?? []).some((s) => s.title.toLowerCase().includes(q)),
    );
  });

  isExpanded(chapterIndex: number): boolean {
    if (this.search().trim().length > 0) return true;
    if (this.collapsedSet().has(chapterIndex)) return false;
    return (
      this.expandedSet().has(chapterIndex) ||
      chapterIndex === this.currentChapter()
    );
  }

  toggleChapter(chapterIndex: number, event: Event): void {
    event.stopPropagation();
    const currentlyExpanded = this.isExpanded(chapterIndex);
    const nextExp = new Set(this.expandedSet());
    const nextCol = new Set(this.collapsedSet());
    if (currentlyExpanded) {
      nextExp.delete(chapterIndex);
      nextCol.add(chapterIndex);
    } else {
      nextCol.delete(chapterIndex);
      nextExp.add(chapterIndex);
    }
    this.expandedSet.set(nextExp);
    this.collapsedSet.set(nextCol);
  }

  matchingSubtitles(ch: BookTocChapter): BookTocSubtitle[] {
    const subs = ch.subtitles ?? [];
    const q = this.search().trim().toLowerCase();
    if (!q) return subs;
    const matched = subs.filter((s) => s.title.toLowerCase().includes(q));
    return matched.length > 0 ? matched : subs;
  }

  selectSubtitle(chapterIndex: number, sub: BookTocSubtitle): void {
    this.subtitleSelected.emit({
      chapter: chapterIndex,
      page: sub.pageNumber > 0 ? sub.pageNumber : undefined,
      line: sub.lineNumber >= 0 ? sub.lineNumber : undefined,
    });
  }
}

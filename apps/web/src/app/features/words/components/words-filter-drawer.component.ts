import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { CaSearchBarComponent } from '../../../shared/ui/inputs/ca-search-bar.component';
import {
  CaSegment,
  CaSegmentedControlComponent,
} from '../../../shared/ui/inputs/ca-segmented-control.component';
import {
  BIBLE_BOOK_LIST,
  CATEGORY_DEFINITIONS,
  ReadingOrder,
  TAG_DEFINITIONS,
  TestamentFilter,
  WordsFilterState,
  countActiveFilters,
} from '../models/words-feed.model';

const ORDER_OPTIONS: readonly { id: ReadingOrder; label: string; icon: string }[] = [
  { id: 'daily', label: 'Daily Word', icon: 'today' },
  { id: 'random', label: 'Random Deck', icon: 'shuffle' },
  { id: 'canonical', label: 'Canonical', icon: 'format_list_numbered' },
  { id: 'bookmarked', label: 'Bookmarked', icon: 'bookmark' },
];

const TESTAMENT_OPTIONS: readonly { id: TestamentFilter; label: string }[] = [
  { id: 'all', label: 'All (66)' },
  { id: 'ot', label: 'Old Testament (39)' },
  { id: 'nt', label: 'New Testament (27)' },
];

@Component({
  selector: 'app-words-filter-drawer',
  standalone: true,
  imports: [
    CaModalSheetComponent,
    CaButtonComponent,
    CaChipComponent,
    CaSearchBarComponent,
    CaSegmentedControlComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Feed Filters & Order" (closed)="closed.emit()">
      <div class="filter-scroll">
        <section class="filter-section">
          <h3 class="sec-title">Reading Order</h3>
          <div class="order-grid" role="group" aria-label="Reading order">
            @for (opt of orderOptions; track opt.id) {
              <button
                type="button"
                class="order-card"
                [class.active]="readingOrder() === opt.id"
                [attr.aria-pressed]="readingOrder() === opt.id"
                (click)="readingOrder.set(opt.id)"
              >
                <span class="material-symbols-rounded order-icon" aria-hidden="true">{{ opt.icon }}</span>
                <span>{{ opt.label }}</span>
              </button>
            }
          </div>
        </section>

        <section class="filter-section">
          <h3 class="sec-title">Testament</h3>
          <ca-segmented-control
            class="seg-row"
            [segments]="testamentSegments"
            [value]="testamentFilter()"
            [fullWidth]="true"
            size="sm"
            ariaLabel="Testament filter"
            (valueChange)="setTestament($event)"
          />
        </section>

        <section class="filter-section">
          <div class="sec-head">
            <h3 class="sec-title">Book</h3>
            <span class="sec-meta">
              {{ selectedBookName() }}
              @if (bookNumberFilter() !== null) {
                ·
                <button
                  type="button"
                  class="link-btn"
                  (click)="bookNumberFilter.set(null)"
                >
                  Clear
                </button>
              }
            </span>
          </div>
          <ca-search-bar
            placeholder="Search 66 books..."
            [value]="bookQuery()"
            (valueChange)="bookQuery.set($event)"
          />
          <div class="book-grid" role="group" aria-label="Bible book filter">
            <button
              type="button"
              class="book-cell"
              [class.active]="bookNumberFilter() === null"
              [attr.aria-pressed]="bookNumberFilter() === null"
              (click)="bookNumberFilter.set(null)"
            >
              All Books
            </button>
            @for (b of filteredBooks(); track b.bookNumber) {
              <button
                type="button"
                class="book-cell"
                [class.active]="bookNumberFilter() === b.bookNumber"
                [attr.aria-pressed]="bookNumberFilter() === b.bookNumber"
                (click)="bookNumberFilter.set(b.bookNumber)"
              >
                {{ b.name }}
              </button>
            } @empty {
              <p class="book-empty" role="status" aria-live="polite">
                No books match “{{ bookQuery().trim() }}”.
              </p>
            }
          </div>
        </section>

        <section class="filter-section">
          <div class="sec-head">
            <h3 class="sec-title">Categories</h3>
            @if (selectedCategories().length > 0) {
              <button
                type="button"
                class="link-btn"
                (click)="selectedCategories.set([])"
              >
                Clear ({{ selectedCategories().length }})
              </button>
            }
          </div>
          <div class="chip-grid" role="group" aria-label="Categories">
            @for (c of categories; track c.id) {
              <ca-chip
                variant="filter"
                size="sm"
                [label]="c.label"
                [leadingIcon]="c.icon"
                [selected]="selectedCategories().includes(c.id)"
                (clicked)="toggleCategory(c.id)"
              />
            }
          </div>
        </section>

        <section class="filter-section">
          <div class="sec-head">
            <h3 class="sec-title">Tags</h3>
            @if (selectedTags().length > 0) {
              <button
                type="button"
                class="link-btn"
                (click)="selectedTags.set([])"
              >
                Clear ({{ selectedTags().length }})
              </button>
            }
          </div>
          <div class="chip-grid" role="group" aria-label="Tags">
            @for (tag of tags; track tag) {
              <ca-chip
                variant="filter"
                size="sm"
                [label]="formatTag(tag)"
                [selected]="selectedTags().includes(tag)"
                (clicked)="toggleTag(tag)"
              />
            }
          </div>
        </section>
      </div>

      <div class="sheet-footer">
        <ca-button variant="outlined" size="md" (clicked)="resetAll()">
          Reset All
        </ca-button>
        <ca-button variant="filled" size="md" (clicked)="apply()">
          Apply Filters{{ draftCount() > 0 ? ' (' + draftCount() + ')' : '' }}
        </ca-button>
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .filter-scroll {
        display: flex;
        flex-direction: column;
        gap: 20px;
        max-height: 64dvh;
        overflow-y: auto;
        padding: 4px 8px 6px 2px;
        scrollbar-width: thin;
        scrollbar-color: var(--surface-border) transparent;
      }

      .filter-scroll::-webkit-scrollbar,
      .book-grid::-webkit-scrollbar {
        width: 5px;
      }

      .filter-scroll::-webkit-scrollbar-thumb,
      .book-grid::-webkit-scrollbar-thumb {
        border-radius: var(--radius-pill);
        background-color: var(--surface-border);
      }

      .filter-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .filter-section + .filter-section {
        padding-top: 16px;
        border-top: 1px solid var(--surface-border);
      }

      .sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .sec-title {
        margin: 0;
        font-size: 11.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--on-surface-muted);
      }

      .sec-meta {
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .link-btn {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-text);
        border-radius: var(--radius-xs);
        padding: 2px 4px;
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .link-btn:active {
        background-color: var(--accent-soft);
      }

      .link-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .order-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      @media (min-width: 520px) {
        .order-grid {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
      }

      .order-card {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 10px 8px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 12.5px;
        font-weight: 600;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .order-card:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .order-card.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .order-card:focus-visible,
      .seg-btn:focus-visible,
      .book-cell:focus-visible,
      .choice-chip:focus-visible,
      .btn-secondary:focus-visible,
      .btn-primary:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .order-icon {
        font-size: 20px;
      }

      .seg-row {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 4px;
        padding: 4px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .seg-btn {
        height: 34px;
        padding-inline: 4px;
        border-radius: var(--radius-sm);
        font-size: 12px;
        font-weight: 500;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .seg-btn:active {
        background-color: var(--surface);
        color: var(--on-surface);
      }

      .seg-btn.active {
        background-color: var(--surface);
        color: var(--on-surface);
        font-weight: 600;
        box-shadow: var(--shadow-1);
      }

      .book-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
        gap: 6px;
        max-height: 152px;
        overflow-y: auto;
        padding-right: 4px;
        scrollbar-width: thin;
        scrollbar-color: var(--surface-border) transparent;
      }

      .book-cell {
        height: 32px;
        padding: 0 10px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 12.5px;
        font-weight: 500;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .book-cell:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .book-cell.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
        font-weight: 600;
      }

      .book-empty {
        grid-column: 1 / -1;
        margin: 4px 0 0;
        font-size: 12.5px;
        color: var(--on-surface-muted);
      }

      .chip-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .choice-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 12.5px;
        font-weight: 500;
        white-space: nowrap;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .choice-chip:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .choice-chip.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
        font-weight: 600;
      }

      .chip-icon {
        font-size: 16px;
      }

      .sheet-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        padding-top: 12px;
        border-top: 1px solid var(--surface-border);
      }

      .btn-secondary {
        height: 40px;
        padding: 0 16px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 13px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .btn-secondary:active {
        background-color: var(--surface-variant);
      }

      .btn-primary {
        flex: 1;
        height: 40px;
        padding: 0 18px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 14px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .btn-primary:active {
        background-color: var(--accent-pressed);
      }

      .count-pill {
        padding: 2px 7px;
        border-radius: var(--radius-pill);
        background-color: color-mix(in srgb, var(--on-accent) 24%, transparent);
        font-size: 12px;
        font-weight: 700;
      }

      @media (hover: hover) {
        .link-btn:hover {
          background-color: var(--accent-soft);
        }

        .order-card:hover:not(.active),
        .book-cell:hover:not(.active),
        .choice-chip:hover:not(.active) {
          border-color: var(--accent);
        }

        .seg-btn:hover:not(.active) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }

        .btn-secondary:hover {
          background-color: var(--surface-variant);
        }

        .btn-primary:hover {
          background-color: var(--accent-hover);
        }
      }

      @media (pointer: coarse) {
        .link-btn,
        .seg-btn,
        .book-cell,
        .choice-chip,
        .btn-secondary,
        .btn-primary {
          min-height: 44px;
        }
      }
    `,
  ],
})
export class WordsFilterDrawerComponent implements OnInit {
  readonly currentFilter = input.required<WordsFilterState>();
  readonly applied = output<WordsFilterState>();
  readonly closed = output<void>();

  readonly orderOptions = ORDER_OPTIONS;
  readonly testamentOptions = TESTAMENT_OPTIONS;
  readonly testamentSegments: readonly CaSegment<TestamentFilter>[] = TESTAMENT_OPTIONS.map(
    (t) => ({ value: t.id, label: t.label }),
  );
  readonly categories = CATEGORY_DEFINITIONS;
  readonly tags = TAG_DEFINITIONS;

  readonly readingOrder = signal<ReadingOrder>('daily');
  readonly testamentFilter = signal<TestamentFilter>('all');
  readonly bookNumberFilter = signal<number | null>(null);
  readonly selectedCategories = signal<string[]>([]);
  readonly selectedTags = signal<string[]>([]);
  readonly bookQuery = signal<string>('');

  readonly filteredBooks = computed(() => {
    const test = this.testamentFilter();
    const q = this.bookQuery().trim().toLowerCase();
    return BIBLE_BOOK_LIST.filter((b) => {
      if (test !== 'all' && b.testament !== test) return false;
      if (q && !b.name.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  readonly selectedBookName = computed(() => {
    const num = this.bookNumberFilter();
    if (num === null) return 'All Books';
    return BIBLE_BOOK_LIST.find((b) => b.bookNumber === num)?.name ?? 'All Books';
  });

  readonly draftCount = computed(() =>
    countActiveFilters({
      readingOrder: this.readingOrder(),
      activeTopic: this.currentFilter().activeTopic,
      testamentFilter: this.testamentFilter(),
      bookNumberFilter: this.bookNumberFilter(),
      selectedCategories: this.selectedCategories(),
      selectedTags: this.selectedTags(),
    }),
  );

  ngOnInit(): void {
    const cur = this.currentFilter();
    this.readingOrder.set(cur.readingOrder);
    this.testamentFilter.set(cur.testamentFilter);
    this.bookNumberFilter.set(cur.bookNumberFilter);
    this.selectedCategories.set([...cur.selectedCategories]);
    this.selectedTags.set([...cur.selectedTags]);
  }

  setTestament(t: TestamentFilter): void {
    this.testamentFilter.set(t);
    const bookNum = this.bookNumberFilter();
    if (bookNum !== null) {
      const book = BIBLE_BOOK_LIST.find((b) => b.bookNumber === bookNum);
      if (book && t !== 'all' && book.testament !== t) {
        this.bookNumberFilter.set(null);
      }
    }
  }

  toggleCategory(id: string): void {
    this.selectedCategories.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  toggleTag(tag: string): void {
    this.selectedTags.update((list) =>
      list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag],
    );
  }

  formatTag(tag: string): string {
    return tag
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  resetAll(): void {
    this.readingOrder.set('daily');
    this.testamentFilter.set('all');
    this.bookNumberFilter.set(null);
    this.selectedCategories.set([]);
    this.selectedTags.set([]);
    this.bookQuery.set('');
  }

  apply(): void {
    this.applied.emit({
      readingOrder: this.readingOrder(),
      activeTopic: this.currentFilter().activeTopic,
      testamentFilter: this.testamentFilter(),
      bookNumberFilter: this.bookNumberFilter(),
      selectedCategories: this.selectedCategories(),
      selectedTags: this.selectedTags(),
    });
    this.closed.emit();
  }
}

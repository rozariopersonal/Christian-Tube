import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { BibleBook, BibleVerse } from '../models/bible.model';
import { BibleReaderStateService } from '../services/bible-reader-state.service';

export type BiblePickerTab = 'books' | 'chapters' | 'verses';

export interface BibleSelectionTarget {
  bookNumber: number;
  chapter: number;
  verse?: number;
}

@Component({
  selector: 'app-bible-book-chapter-sheet',
  standalone: true,
  imports: [CaModalSheetComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Go to passage" (closed)="closed.emit()">
      <div class="picker-tabs" role="tablist" aria-label="Passage selector tabs">
        <button
          type="button"
          role="tab"
          id="picker-tab-books"
          class="picker-tab"
          [class.active]="pickerTab() === 'books'"
          [attr.aria-selected]="pickerTab() === 'books'"
          aria-controls="picker-panel-books"
          (click)="pickerTab.set('books')"
        >
          BOOKS
        </button>
        <button
          type="button"
          role="tab"
          id="picker-tab-chapters"
          class="picker-tab"
          [class.active]="pickerTab() === 'chapters'"
          [attr.aria-selected]="pickerTab() === 'chapters'"
          aria-controls="picker-panel-chapters"
          (click)="pickerTab.set('chapters')"
        >
          CHAPTERS
        </button>
        <button
          type="button"
          role="tab"
          id="picker-tab-verses"
          class="picker-tab"
          [class.active]="pickerTab() === 'verses'"
          [attr.aria-selected]="pickerTab() === 'verses'"
          aria-controls="picker-panel-verses"
          (click)="openVersesTab()"
        >
          VERSES
        </button>
      </div>

      @if (pickerTab() === 'books') {
        <div
          id="picker-panel-books"
          role="tabpanel"
          aria-labelledby="picker-tab-books"
          class="books-list"
        >
          @for (b of books(); track b.bookNumber) {
            <button
              type="button"
              class="book-row"
              [class.active]="b.bookNumber === draftBook().bookNumber"
              [attr.aria-pressed]="b.bookNumber === draftBook().bookNumber"
              (click)="pickBook(b)"
            >
              <span>{{ b.name }}</span>
            </button>
          }
        </div>
      } @else if (pickerTab() === 'chapters') {
        <div id="picker-panel-chapters" role="tabpanel" aria-labelledby="picker-tab-chapters">
          <div class="chapter-pick-head">
            <strong>{{ draftBook().name }}</strong>
            <ca-button
              variant="filled"
              size="sm"
              [label]="'Open Ch. ' + draftChapter()"
              (clicked)="apply(draftBook().bookNumber, draftChapter())"
            />
          </div>
          <div class="chapters-grid" role="group" [attr.aria-label]="draftBook().name + ' chapters'">
            @for (ch of chapterNumbers(); track ch) {
              @let isCurrent = draftBook().bookNumber === currentBook().bookNumber && ch === draftChapter();
              <button
                type="button"
                class="ch-cell"
                [class.active]="isCurrent"
                [attr.aria-pressed]="isCurrent"
                [attr.aria-label]="'Chapter ' + ch"
                (click)="pickChapter(ch)"
              >
                {{ ch }}
              </button>
            }
          </div>
        </div>
      } @else {
        <div id="picker-panel-verses" role="tabpanel" aria-labelledby="picker-tab-verses">
          <div class="chapter-pick-head">
            <strong>{{ draftBook().name }} {{ draftChapter() }}</strong>
            <ca-button
              variant="filled"
              size="sm"
              label="Read Chapter"
              (clicked)="apply(draftBook().bookNumber, draftChapter())"
            />
          </div>
          @if (loadingVerses()) {
            <p class="status-msg" role="status" aria-live="polite" aria-busy="true">
              Loading verses...
            </p>
          } @else if (versesError()) {
            <div class="status-error" role="alert">
              <p class="status-msg">{{ versesError() }}</p>
              <ca-button variant="outlined" size="sm" label="Retry" (clicked)="openVersesTab()" />
            </div>
          } @else if (pickerVerses().length === 0) {
            <p class="status-msg" role="status" aria-live="polite">
              No verses found for this chapter.
            </p>
          } @else {
            <div
              class="chapters-grid"
              role="group"
              [attr.aria-label]="draftBook().name + ' ' + draftChapter() + ' verses'"
            >
              @for (v of pickerVerses(); track v.verse) {
                <button
                  type="button"
                  class="ch-cell"
                  [attr.aria-label]="'Verse ' + v.verse"
                  (click)="apply(draftBook().bookNumber, draftChapter(), v.verse)"
                >
                  {{ v.verse }}
                </button>
              }
            </div>
          }
        </div>
      }
    </ca-modal-sheet>
  `,
  styles: [
    `
      .picker-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        border-bottom: 1px solid var(--surface-border);
      }

      .picker-tab {
        min-height: 44px;
        padding: 10px 6px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.05em;
        color: var(--on-surface-muted);
        border-bottom: 2px solid transparent;
      }

      .picker-tab.active {
        color: var(--accent-text);
        border-bottom-color: var(--accent);
      }

      .books-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 55dvh;
        overflow-y: auto;
      }

      .book-row {
        width: 100%;
        min-height: 48px;
        padding: 10px 16px;
        text-align: start;
        border-radius: var(--radius-sm);
        font-size: 1rem;
      }

      .book-row.active {
        color: var(--accent-text);
        background-color: var(--accent-soft);
        font-weight: 700;
      }

      @media (hover: hover) {
        .picker-tab:hover,
        .book-row:hover,
        .ch-cell:hover {
          background-color: var(--surface-hover);
        }
      }

      .picker-tab:active,
      .book-row:active,
      .ch-cell:active,
      .pill-chip:active {
        background-color: var(--accent-soft);
      }

      button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .chapter-pick-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }

      .chapters-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(44px, 64px));
        gap: 10px;
        padding: 16px 4px;
        justify-content: center;
        max-height: 50dvh;
        overflow-y: auto;
      }

      .ch-cell {
        aspect-ratio: 1;
        min-height: 44px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        font-size: 1.125rem;
        font-weight: 600;
      }

      .ch-cell.active {
        background-color: var(--accent);
        color: var(--on-accent);
        border-color: var(--accent);
      }

      .status-msg {
        padding: 20px 0;
        text-align: center;
        color: var(--on-surface-muted);
      }

      .status-error {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3) 0;
      }

      .status-error .status-msg {
        padding: 0;
      }

      @media (pointer: coarse) {
        .picker-tab,
        .ch-cell,
        .pill-chip {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleBookChapterSheetComponent implements OnInit {
  private readonly readerState = inject(BibleReaderStateService);

  readonly books = input.required<BibleBook[]>();
  readonly currentBook = input.required<BibleBook>();
  readonly currentChapter = input.required<number>();
  readonly initialTab = input<BiblePickerTab>('books');

  readonly selectionApplied = output<BibleSelectionTarget>();
  readonly closed = output<void>();

  readonly pickerTab = signal<BiblePickerTab>('books');
  private verseRequest = 0;
  readonly draftBook = signal<BibleBook>({
    bookNumber: 1,
    name: 'Genesis',
    chapters: 50,
  });
  readonly draftChapter = signal<number>(1);
  readonly pickerVerses = signal<BibleVerse[]>([]);
  readonly loadingVerses = signal<boolean>(false);
  readonly versesError = signal<string | null>(null);

  readonly chapterNumbers = computed(() =>
    Array.from({ length: this.draftBook().chapters }, (_, i) => i + 1),
  );

  ngOnInit(): void {
    this.draftBook.set(this.currentBook());
    this.draftChapter.set(this.currentChapter());
    this.pickerTab.set(this.initialTab());
    if (this.initialTab() === 'verses') {
      void this.loadVerses();
    }
  }

  pickBook(b: BibleBook): void {
    this.draftBook.set(b);
    if (this.draftChapter() > b.chapters) this.draftChapter.set(1);
    this.verseRequest++;
    this.pickerVerses.set([]);
    this.pickerTab.set('chapters');
  }

  pickChapter(ch: number): void {
    this.draftChapter.set(ch);
    this.openVersesTab();
  }

  openVersesTab(): void {
    this.pickerTab.set('verses');
    void this.loadVerses();
  }

  apply(bookNumber: number, chapter: number, verse?: number): void {
    this.selectionApplied.emit({ bookNumber, chapter, verse });
  }

  private async loadVerses(): Promise<void> {
    const request = ++this.verseRequest;
    this.loadingVerses.set(true);
    this.versesError.set(null);
    try {
      const verses = await this.readerState.loadVersesForChapter(
        this.draftBook().bookNumber,
        this.draftChapter(),
      );
      if (request !== this.verseRequest) return;
      this.pickerVerses.set(verses);
    } catch {
      if (request !== this.verseRequest) return;
      this.pickerVerses.set([]);
      this.versesError.set('Unable to load verses right now.');
    } finally {
      if (request === this.verseRequest) {
        this.loadingVerses.set(false);
      }
    }
  }
}

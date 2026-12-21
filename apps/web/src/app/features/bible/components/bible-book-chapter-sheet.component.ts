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
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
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
  imports: [ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Go to passage" (closed)="closed.emit()">
      <div class="picker-tabs">
        <button
          type="button"
          class="picker-tab"
          [class.active]="pickerTab() === 'books'"
          [attr.aria-pressed]="pickerTab() === 'books'"
          (click)="pickerTab.set('books')"
        >
          BOOKS
        </button>
        <button
          type="button"
          class="picker-tab"
          [class.active]="pickerTab() === 'chapters'"
          [attr.aria-pressed]="pickerTab() === 'chapters'"
          (click)="pickerTab.set('chapters')"
        >
          CHAPTERS
        </button>
        <button
          type="button"
          class="picker-tab"
          [class.active]="pickerTab() === 'verses'"
          [attr.aria-pressed]="pickerTab() === 'verses'"
          (click)="openVersesTab()"
        >
          VERSES
        </button>
      </div>

      @if (pickerTab() === 'books') {
        <div class="books-list">
          @for (b of books(); track b.bookNumber) {
            <button
              type="button"
              class="book-row"
              [class.active]="b.bookNumber === draftBook().bookNumber"
              (click)="pickBook(b)"
            >
              <span>{{ b.name }}</span>
            </button>
          }
        </div>
      } @else if (pickerTab() === 'chapters') {
        <div class="chapter-pick-head">
          <strong>{{ draftBook().name }}</strong>
          <button
            type="button"
            class="pill-chip active"
            (click)="apply(draftBook().bookNumber, draftChapter())"
          >
            Open Ch. {{ draftChapter() }}
          </button>
        </div>
        <div class="chapters-grid">
          @for (ch of chapterNumbers(); track ch) {
            <button
              type="button"
              class="ch-cell"
              [class.active]="
                draftBook().bookNumber === currentBook().bookNumber && ch === draftChapter()
              "
              (click)="pickChapter(ch)"
            >
              {{ ch }}
            </button>
          }
        </div>
      } @else {
        <div class="chapter-pick-head">
          <strong>{{ draftBook().name }} {{ draftChapter() }}</strong>
          <button
            type="button"
            class="pill-chip active"
            (click)="apply(draftBook().bookNumber, draftChapter())"
          >
            Read Chapter
          </button>
        </div>
        @if (loadingVerses()) {
          <p class="status-msg" role="status">Loading verses...</p>
        } @else if (pickerVerses().length === 0) {
          <p class="status-msg" role="status">No verses found for this chapter.</p>
        } @else {
          <div class="chapters-grid">
            @for (v of pickerVerses(); track v.verse) {
              <button
                type="button"
                class="ch-cell"
                (click)="apply(draftBook().bookNumber, draftChapter(), v.verse)"
              >
                {{ v.verse }}
              </button>
            }
          </div>
        }
      }
    </app-modal-sheet>
  `,
  styles: [
    `
      .picker-tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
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

      .book-row:hover,
      .ch-cell:hover {
        background-color: var(--surface-hover);
      }

      button:focus-visible {
        outline: 2px solid var(--accent);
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
    const verses = await this.readerState.loadVersesForChapter(
      this.draftBook().bookNumber,
      this.draftChapter(),
    );
    if (request !== this.verseRequest) return;
    this.pickerVerses.set(verses);
    this.loadingVerses.set(false);
  }
}

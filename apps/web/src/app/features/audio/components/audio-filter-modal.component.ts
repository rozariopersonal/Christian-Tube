import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  computed,
  signal,
} from '@angular/core';
import { languageMetaFromCode } from '../../../shared/ui/language-meta';

export interface AudioFilterDraft {
  languages: string[];
  topics: string[];
  books: string[];
}

export const BIBLE_BOOKS_OT: readonly string[] = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
];

export const BIBLE_BOOKS_NT: readonly string[] = [
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation',
];

@Component({
  selector: 'app-audio-filter-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open) {
      <div class="modal-backdrop" (click)="closed.emit()">
        <div
          class="modal-panel filter-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Filter audio"
          (click)="$event.stopPropagation()"
        >
          <header class="filter-head">
            <h2 class="font-display">Filter Audio</h2>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close filters"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </header>

          <div class="filter-body">
            @if (availableLanguages.length > 0) {
              <section class="filter-section">
                <h3 class="section-label">Language</h3>
                <div class="chip-grid">
                  @for (code of availableLanguages; track code) {
                    <button
                      type="button"
                      class="pill-chip"
                      [class.active]="draftLanguages().includes(code)"
                      (click)="toggleLanguage(code)"
                    >
                      {{ langLabel(code) }}
                    </button>
                  }
                </div>
              </section>
            }

            @if (availableTopics.length > 0) {
              <section class="filter-section">
                <h3 class="section-label">Topic</h3>
                <div class="chip-grid">
                  @for (topic of availableTopics; track topic) {
                    <button
                      type="button"
                      class="pill-chip"
                      [class.active]="draftTopics().includes(topic)"
                      (click)="toggleTopic(topic)"
                    >
                      {{ topic }}
                    </button>
                  }
                </div>
              </section>
            }

            <section class="filter-section">
              <div class="book-head">
                <h3 class="section-label">Bible Book</h3>
                <div class="testament-tabs">
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="testament() === 'ot'"
                    (click)="testament.set('ot')"
                  >
                    Old Testament
                  </button>
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="testament() === 'nt'"
                    (click)="testament.set('nt')"
                  >
                    New Testament
                  </button>
                </div>
              </div>
              <div class="chip-grid">
                @for (book of visibleBooks(); track book) {
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="draftBooks().includes(book)"
                    (click)="toggleBook(book)"
                  >
                    {{ book }}
                  </button>
                }
              </div>
            </section>
          </div>

          <footer class="filter-footer">
            <button
              type="button"
              class="pill-chip"
              [disabled]="activeDraftCount() === 0"
              (click)="resetDraft()"
            >
              Reset
            </button>
            <button type="button" class="pill-chip active apply-btn" (click)="applyDraft()">
              @if (previewCount !== null) {
                Show {{ previewCount }} results
              } @else {
                Apply Filters
              }
            </button>
          </footer>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .filter-panel {
        max-width: 640px;
        max-height: 88dvh;
      }

      .filter-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 18px;
        border-bottom: 1px solid var(--surface-border);
      }

      .filter-head h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
      }

      .filter-body {
        flex: 1;
        overflow-y: auto;
        padding: 16px 18px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .filter-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .section-label {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--on-surface-muted);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .book-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }

      .testament-tabs {
        display: flex;
        gap: 6px;
      }

      .chip-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .filter-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 18px;
        border-top: 1px solid var(--surface-border);
        background-color: var(--surface);
      }

      .apply-btn {
        min-height: 38px;
        padding: 0 18px;
        font-weight: 600;
      }
    `,
  ],
})
export class AudioFilterModalComponent implements OnChanges {
  @Input() open = false;
  @Input() availableLanguages: string[] = [];
  @Input() availableTopics: string[] = [];
  @Input() initialDraft: AudioFilterDraft = { languages: [], topics: [], books: [] };
  @Input() previewCount: number | null = null;

  @Output() draftChanged = new EventEmitter<AudioFilterDraft>();
  @Output() applied = new EventEmitter<AudioFilterDraft>();
  @Output() closed = new EventEmitter<void>();

  readonly draftLanguages = signal<string[]>([]);
  readonly draftTopics = signal<string[]>([]);
  readonly draftBooks = signal<string[]>([]);
  readonly testament = signal<'ot' | 'nt'>('nt');

  readonly visibleBooks = computed(() =>
    this.testament() === 'ot' ? BIBLE_BOOKS_OT : BIBLE_BOOKS_NT,
  );

  readonly activeDraftCount = computed(
    () =>
      this.draftLanguages().length +
      this.draftTopics().length +
      this.draftBooks().length,
  );

  ngOnChanges(): void {
    if (this.open) {
      this.draftLanguages.set([...this.initialDraft.languages]);
      this.draftTopics.set([...this.initialDraft.topics]);
      this.draftBooks.set([...this.initialDraft.books]);
    }
  }

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  toggleLanguage(code: string): void {
    const cur = this.draftLanguages();
    this.draftLanguages.set(
      cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code],
    );
    this.emitDraft();
  }

  toggleTopic(topic: string): void {
    const cur = this.draftTopics();
    this.draftTopics.set(
      cur.includes(topic) ? cur.filter((t) => t !== topic) : [...cur, topic],
    );
    this.emitDraft();
  }

  toggleBook(book: string): void {
    const cur = this.draftBooks();
    this.draftBooks.set(
      cur.includes(book) ? cur.filter((b) => b !== book) : [...cur, book],
    );
    this.emitDraft();
  }

  resetDraft(): void {
    this.draftLanguages.set([]);
    this.draftTopics.set([]);
    this.draftBooks.set([]);
    this.emitDraft();
  }

  applyDraft(): void {
    this.applied.emit(this.snapshot());
  }

  private emitDraft(): void {
    this.draftChanged.emit(this.snapshot());
  }

  private snapshot(): AudioFilterDraft {
    return {
      languages: [...this.draftLanguages()],
      topics: [...this.draftTopics()],
      books: [...this.draftBooks()],
    };
  }
}

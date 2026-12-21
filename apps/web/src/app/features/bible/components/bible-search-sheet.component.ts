import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { ScriptureRefParserService } from '../../books/services/scripture-ref-parser.service';
import { BibleBook, BibleVerse } from '../models/bible.model';
import { BibleService } from '../services/bible.service';

const BIBLE_RECENTS_KEY = 'ct_web_bible_search_recents_v1';

export interface BibleSearchHit {
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  endVerse?: number | null;
  kind?: 'verse' | 'passage';
  reference?: string;
  text: string;
}

@Component({
  selector: 'app-bible-search-sheet',
  standalone: true,
  imports: [FormsModule, ModalSheetComponent, BibleVersionPickerComponent, SearchRecentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Search Bible" (closed)="closed.emit()">
      <form class="search-form" (submit)="runSearch($event)">
        <div class="sheet-search">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            placeholder="Search words or reference (e.g. John 3:16)..."
            aria-label="Search Bible verses or reference"
            [ngModel]="query()"
            name="q"
            (ngModelChange)="query.set($event)"
          />
          @if (query()) {
            <button
              type="button"
              class="clear-btn"
              aria-label="Clear search"
              (click)="clearSearch()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
        <app-bible-version-picker
          contextKey="bible-search"
          [maxSelections]="1"
          [alignRight]="true"
          (selectionChanged)="onVersionChange($event.primary)"
        />
        <button type="submit" class="pill-chip active">Search</button>
      </form>

      @if (hintMessage()) {
        <p class="hint-msg" role="status">{{ hintMessage() }}</p>
      }

      @if (showsRecents()) {
        <app-search-recents
          [terms]="matchingRecents()"
          [highlight]="query()"
          [showClearAll]="true"
          [showFill]="true"
          (picked)="submitRecent($event)"
          (filled)="fillRecent($event)"
          (removed)="removeRecent($event)"
          (clearedAll)="clearAllRecents()"
        />
      }

      @if (searching()) {
        <div class="status-state" role="status" aria-busy="true">
          <span class="spinner" aria-hidden="true"></span>
          <p class="status-msg">Searching Bible...</p>
        </div>
      } @else if (searchError()) {
        <div class="status-state" role="alert">
          <span class="material-symbols-rounded empty-icon" aria-hidden="true">error_outline</span>
          <p class="status-msg">{{ searchError() }}</p>
        </div>
      } @else if (searched() && results().length === 0) {
        <div class="status-state" role="status">
          <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
          <p class="status-msg">No verses matched "{{ lastQuery() }}".</p>
        </div>
      } @else if (results().length > 0) {
        <div class="search-ai-action">
          <button type="button" class="pill-chip active ask-ai-btn" (click)="askAiAboutResults()">
            <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
            Ask AI about these verses
          </button>
        </div>
        <div class="results-meta">
          <span class="results-count" role="status">
            {{ results().length }} {{ results().length === 1 ? 'result' : 'results' }}
            @if (offlineFallback()) {
              <span>in {{ currentBook().name }}</span>
            }
          </span>
          @if (translating()) {
            <span class="translating-badge" role="status" aria-busy="true">
              <span class="spinner small" aria-hidden="true"></span>
              Updating version...
            </span>
          }
        </div>
        @if (offlineFallback()) {
          <p class="fallback-notice" role="status">
            Offline mode — showing matches in {{ currentBook().name }} only.
          </p>
        }
        <div class="results-list" role="list" aria-label="Bible search results">
          @for (r of results(); track $index) {
            <button
              type="button"
              class="result-row"
              role="listitem"
              [attr.aria-label]="(r.reference || (r.bookName + ' ' + r.chapter + ':' + r.verse)) + ': ' + r.text"
              (click)="jumpTo.emit({ bookNumber: r.bookNumber, chapter: r.chapter, verse: r.verse })"
            >
              <div class="res-head">
                <span class="res-ref">
                  {{ r.reference || (r.bookName + ' ' + r.chapter + ':' + r.verse) }}
                </span>
                @if (r.kind === 'passage') {
                  <span class="res-kind-pill">Passage</span>
                }
              </div>
              <p class="res-text">{{ r.text }}</p>
            </button>
          }
        </div>
        @if (query().trim().length >= 2) {
          <button type="button" class="full-results-btn" (click)="openFullResults()">
            Open full results screen
            <span class="material-symbols-rounded" aria-hidden="true">arrow_forward</span>
          </button>
        }
      }
    </app-modal-sheet>
  `,
  styles: [
    `
      .search-form {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }

      .sheet-search {
        flex: 1 1 180px;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        height: 40px;
        padding: 0 10px 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .sheet-search:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .sheet-search input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: 14px;
        min-width: 0;
      }

      .sheet-search input::placeholder {
        color: var(--on-surface-muted);
      }

      .clear-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .clear-btn .material-symbols-rounded {
        font-size: 16px;
      }

      @media (hover: hover) {
        .clear-btn:hover {
          background-color: var(--surface);
          color: var(--on-surface);
        }
      }

      .clear-btn:active {
        background-color: var(--surface-hover);
      }

      .hint-msg {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .status-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 24px 12px;
      }

      .empty-icon {
        font-size: 36px;
        color: var(--on-surface-muted);
      }

      .status-msg {
        margin: 0;
        text-align: center;
        font-size: 14px;
        color: var(--on-surface-muted);
      }

      .spinner {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid var(--surface-border);
        border-top-color: var(--accent);
        animation: ct-spin 700ms linear infinite;
      }

      .spinner.small {
        width: 14px;
        height: 14px;
      }

      @keyframes ct-spin {
        to { transform: rotate(360deg); }
      }

      .search-ai-action {
        display: flex;
        align-items: center;
      }

      .ask-ai-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .ask-ai-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .results-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .translating-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--accent-text);
        font-weight: 600;
      }

      .fallback-notice {
        margin: 0;
        padding: 6px 10px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .results-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 55dvh;
        overflow-y: auto;
      }

      .result-row {
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        text-align: left;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .result-row:hover {
          border-color: var(--accent);
        }

        .full-results-btn:hover {
          background-color: color-mix(in srgb, var(--accent) 20%, transparent);
        }

        .pill-chip:hover {
          border-color: var(--accent);
        }
      }

      .result-row:active,
      .full-results-btn:active,
      .pill-chip:active {
        opacity: 0.85;
      }

      .result-row:focus-visible,
      .full-results-btn:focus-visible,
      .clear-btn:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .res-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }

      .res-ref {
        display: block;
        font-size: 12px;
        font-weight: 700;
        color: var(--accent-text);
      }

      .res-kind-pill {
        font-size: 10px;
        font-weight: 600;
        padding: 1px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .res-text {
        margin: 0;
        font-size: 13px;
        line-height: 1.45;
        color: var(--on-surface);
      }

      .full-results-btn {
        margin-top: 6px;
        width: 100%;
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 10px 14px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 13px;
        font-weight: 600;
      }

      @media (pointer: coarse) {
        .clear-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .pill-chip,
        .full-results-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleSearchSheetComponent {
  private readonly releases = inject(ReleaseDataService);
  private readonly bible = inject(BibleService);
  private readonly aiSearch = inject(AiSearchLauncherService);
  private readonly router = inject(Router);
  private readonly parser = inject(ScriptureRefParserService);
  private readonly destroyRef = inject(DestroyRef);

  readonly version = input.required<string>();
  readonly currentBook = input.required<BibleBook>();
  readonly jumpTo = output<{ bookNumber: number; chapter: number; verse: number }>();
  readonly closed = output<void>();

  readonly query = signal<string>('');
  readonly lastQuery = signal<string>('');
  readonly hintMessage = signal<string>('');
  readonly searching = signal<boolean>(false);
  readonly translating = signal<boolean>(false);
  readonly searched = signal<boolean>(false);
  readonly offlineFallback = signal<boolean>(false);
  readonly searchError = signal<string>('');
  readonly results = signal<BibleSearchHit[]>([]);

  private readonly recents = signal<string[]>(this.readRecents());
  readonly matchingRecents = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.recents().filter((recent) => !term || recent.toLowerCase().includes(term));
  });
  readonly showsRecents = computed(
    () =>
      !this.searching() &&
      this.matchingRecents().length > 0 &&
      (!this.searched() || this.query().trim() !== this.lastQuery()),
  );

  private rawResults: BibleSearchHit[] = [];
  private searchRunId = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.searchRunId++;
    });
  }

  clearSearch(): void {
    this.searchRunId++;
    this.query.set('');
    this.lastQuery.set('');
    this.hintMessage.set('');
    this.searching.set(false);
    this.translating.set(false);
    this.searched.set(false);
    this.offlineFallback.set(false);
    this.searchError.set('');
    this.rawResults = [];
    this.results.set([]);
  }

  async onVersionChange(versionId: string): Promise<void> {
    const runId = this.searchRunId;
    if (this.rawResults.length > 0) {
      this.translating.set(true);
    }
    try {
      await this.bible.loadVersion(
        versionId,
        this.bible.bookNumber(),
        this.bible.chapter(),
      );
      if (this.rawResults.length > 0) {
        const resolved = await this.bible.resolveSearchHitsInVersion(
          this.rawResults,
          this.bible.version(),
        );
        if (runId === this.searchRunId) {
          this.results.set(resolved);
        }
      }
    } catch {
      if (runId === this.searchRunId) {
        this.searchError.set('Unable to switch Bible version right now.');
      }
    } finally {
      if (runId === this.searchRunId) {
        this.translating.set(false);
      }
    }
  }

  openFullResults(): void {
    const q = this.query().trim();
    this.closed.emit();
    void this.router.navigate(['/bible/search'], {
      queryParams: q ? { q, scope: 'all' } : undefined,
    });
  }

  askAiAboutResults(): void {
    const userQuery = this.lastQuery().trim() || this.query().trim();
    const references = this.results().map(
      (hit) =>
        hit.reference ||
        `${hit.bookName} ${hit.chapter}:${hit.verse}${hit.endVerse ? `-${hit.endVerse}` : ''}`,
    );
    if (userQuery && references.length) {
      this.closed.emit();
      this.aiSearch.launchBibleSearch({ userQuery, references });
    }
  }

  submitRecent(term: string): void {
    this.query.set(term);
    void this.runSearch(new Event('submit'));
  }

  fillRecent(term: string): void {
    this.query.set(term);
  }

  removeRecent(term: string): void {
    this.writeRecents(this.recents().filter((recent) => recent !== term));
  }

  clearAllRecents(): void {
    this.writeRecents([]);
  }

  private readRecents(): string[] {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(BIBLE_RECENTS_KEY) ?? '[]');
      return Array.isArray(stored)
        ? stored
            .filter((term): term is string => typeof term === 'string' && !!term.trim())
            .slice(0, 8)
        : [];
    } catch {
      return [];
    }
  }

  private writeRecents(terms: string[]): void {
    const next = terms.slice(0, 8);
    this.recents.set(next);
    try {
      localStorage.setItem(BIBLE_RECENTS_KEY, JSON.stringify(next));
    } catch {
      // Searches remain available for this sheet even when storage is disabled.
    }
  }

  async runSearch(event: Event): Promise<void> {
    event.preventDefault();
    const raw = this.query().trim();
    if (raw.length < 2) {
      this.hintMessage.set('Enter at least 2 characters to search.');
      return;
    }

    this.writeRecents([
      raw,
      ...this.recents().filter((term) => term.toLowerCase() !== raw.toLowerCase()),
    ]);

    this.hintMessage.set('');
    this.searchError.set('');
    this.offlineFallback.set(false);

    // 1. Check if the query is a direct scripture reference (e.g. "John 3:16" or "mathew 6:33")
    const parsed = this.parser.parseSearchQuery(raw);
    if (parsed) {
      this.jumpTo.emit({
        bookNumber: parsed.bookNumber,
        chapter: parsed.chapter,
        verse: parsed.startVerse,
      });
      return;
    }

    const runId = ++this.searchRunId;
    this.lastQuery.set(raw);
    this.searching.set(true);
    this.searched.set(true);
    this.results.set([]);
    this.rawResults = [];

    // 2. Semantic + hybrid passage search via backend
    try {
      const remote = await this.bible.searchSemantic(raw, 25);
      if (runId !== this.searchRunId) return;
      const mapped: BibleSearchHit[] = [];
      for (const item of remote.results || []) {
        if (item.bookNumber == null || item.chapter == null || item.verse == null) {
          continue;
        }
        mapped.push({
          bookNumber: item.bookNumber,
          bookName: item.bookName ?? `Book ${item.bookNumber}`,
          chapter: item.chapter,
          verse: item.verse,
          endVerse: item.endVerse ?? null,
          kind: item.kind,
          reference: item.reference,
          text: item.text,
        });
      }
      this.rawResults = mapped;
      const localized = await this.bible.resolveSearchHitsInVersion(
        mapped,
        this.bible.version(),
      );
      if (runId !== this.searchRunId) return;
      this.results.set(localized);
      this.searching.set(false);
      return;
    } catch {
      // Fall through to current-book local scan if offline
    }

    if (runId !== this.searchRunId) return;

    // 3. Fallback: search all chapters of the current book
    const q = raw.toLowerCase();
    const book = this.currentBook();
    const hits: BibleSearchHit[] = [];
    let chapterReadFailures = 0;

    for (let ch = 1; ch <= book.chapters; ch++) {
      if (runId !== this.searchRunId || hits.length >= 40) break;
      try {
        const verses = await this.releases.getJson<BibleVerse[]>(
          `bibles/${this.version()}/${book.bookNumber}/${ch}.json`,
        );
        for (const v of verses) {
          if (v.text.toLowerCase().includes(q)) {
            hits.push({
              bookNumber: book.bookNumber,
              bookName: book.name,
              chapter: ch,
              verse: v.verse,
              text: v.text,
            });
            if (hits.length >= 40) break;
          }
        }
      } catch {
        chapterReadFailures++;
      }
    }

    if (runId !== this.searchRunId) return;
    if (hits.length === 0 && book.chapters > 0 && chapterReadFailures >= book.chapters) {
      this.searchError.set('Unable to search right now. Check your connection and try again.');
    } else {
      this.offlineFallback.set(true);
      this.results.set(hits);
    }
    this.searching.set(false);
  }
}

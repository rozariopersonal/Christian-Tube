import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import { BibleSearchScope, BibleSearchSession } from '../services/bible-search-session.service';

const BIBLE_RECENTS_KEY = 'ct_web_bible_search_recents_v1';
const MAX_RECENTS = 20;
const MAX_RESULTS = 50;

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

      <div class="scope-row" role="group" aria-label="Search scope">
        @for (s of scopes; track s.id) {
          <button
            type="button"
            class="pill-chip"
            [class.active]="scope() === s.id"
            [attr.aria-pressed]="scope() === s.id"
            (click)="scope.set(s.id)"
          >
            {{ s.id === 'book' ? currentBook().name : s.label }}
          </button>
        }
      </div>

      @if (showsRecents()) {
        <app-search-recents
          [terms]="matchingRecents()"
          [highlight]="query()"
          [typing]="isTyping()"
          [showClearAll]="true"
          [showFill]="true"
          (picked)="submitRecent($event)"
          (filled)="fillRecent($event)"
          (removed)="removeRecent($event)"
          (clearedAll)="clearAllRecents()"
        />
      }

      @if (searching()) {
        <div class="status-state" role="status" aria-busy="true" aria-label="Searching Bible">
          <span class="spinner" aria-hidden="true"></span>
        </div>
      } @else if (searchError()) {
        <div class="status-state" role="alert">
          <span class="material-symbols-rounded empty-icon" aria-hidden="true">error_outline</span>
          <p class="status-msg">{{ searchError() }}</p>
        </div>
      } @else if (searched() && results().length === 0) {
        <div class="status-state" role="status">
          <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
          <p class="status-msg">No matching verses found for "{{ lastQuery() }}"</p>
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
            {{ results().length }} {{ results().length === 1 ? 'result' : 'results' }} for “{{ lastQuery() }}”
          </span>
          @if (translating()) {
            <span class="translating-badge" role="status" aria-busy="true" aria-label="Updating version">
              <span class="spinner small" aria-hidden="true"></span>
            </span>
          }
        </div>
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
                @if (r.kind === 'passage' || (r.endVerse != null && r.endVerse > r.verse)) {
                  <span class="res-kind-pill">Passage</span>
                }
              </div>
              <p class="res-text">{{ r.text }}</p>
            </button>
          }
        </div>
        @if (query().trim().length >= 1) {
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
      .scope-row {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        flex-shrink: 0;
      }

      .scope-row .pill-chip {
        white-space: nowrap;
        flex-shrink: 0;
      }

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
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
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
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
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
  readonly version = input.required<string>();
  readonly currentBook = input.required<BibleBook>();
  readonly jumpTo = output<{ bookNumber: number; chapter: number; verse: number }>();
  readonly closed = output<void>();

  private readonly session = inject(BibleSearchSession);
  readonly query = this.session.query;
  readonly lastQuery = this.session.lastQuery;
  readonly hintMessage = this.session.hintMessage;
  readonly searching = this.session.searching;
  readonly translating = this.session.translating;
  readonly searched = this.session.searched;
  readonly offlineFallback = this.session.offlineFallback;
  readonly searchError = this.session.searchError;
  readonly allResults = this.session.results;
  readonly activeVersion = this.session.activeVersion;
  readonly scope = this.session.scope;

  readonly scopes: readonly { id: BibleSearchScope; label: string }[] = [
    { id: 'all', label: 'Entire Bible' },
    { id: 'ot', label: 'Old Testament' },
    { id: 'nt', label: 'New Testament' },
    { id: 'book', label: 'Current Book' },
  ];

  /** Hits for the selected scope; scope changes never re-query the backend. */
  readonly results = computed(() => {
    const sc = this.scope();
    const hits = this.allResults();
    if (sc === 'all') return hits;
    const current = this.currentBook().bookNumber;
    return hits.filter((h) =>
      sc === 'ot' ? h.bookNumber <= 39 : sc === 'nt' ? h.bookNumber >= 40 : h.bookNumber === current,
    );
  });
  readonly isTyping = computed(() => this.query().trim().length > 0);
  private readonly recents = signal<string[]>(this.readRecents());
  readonly matchingRecents = computed(() => {
    const term = this.query().trim().toLowerCase();
    return term
      ? this.recents().filter((recent) => recent.toLowerCase().startsWith(term))
      : this.recents();
  });
  readonly showsRecents = computed(
    () =>
      !this.searching() &&
      this.matchingRecents().length > 0 &&
      (!this.searched() || this.query().trim() !== this.lastQuery()),
  );

  private get rawResults(): BibleSearchHit[] {
    return this.session.rawResults;
  }
  private set rawResults(v: BibleSearchHit[]) {
    this.session.rawResults = v;
  }
  private get searchRunId(): number {
    return this.session.searchRunId;
  }
  private set searchRunId(v: number) {
    this.session.searchRunId = v;
  }

  constructor() {
    effect(() => {
      if (!this.activeVersion()) this.activeVersion.set(this.version().trim().toLowerCase());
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
    this.allResults.set([]);
  }

  async onVersionChange(versionId: string): Promise<void> {
    const clean = versionId.trim().toLowerCase();
    if (!clean) return;
    this.activeVersion.set(clean);
    const runId = this.searchRunId;
    if (this.rawResults.length > 0) {
      this.translating.set(true);
    }
    try {
      if (this.rawResults.length > 0) {
        const resolved = await this.bible.resolveSearchHitsInVersion(
          this.rawResults,
          clean,
        );
        if (runId === this.searchRunId) {
          this.allResults.set(resolved);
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
      queryParams: q ? { q } : undefined,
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
            .slice(0, MAX_RECENTS)
        : [];
    } catch {
      return [];
    }
  }

  private writeRecents(terms: string[]): void {
    const next = terms.slice(0, MAX_RECENTS);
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
    if (!raw) {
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
    this.allResults.set([]);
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
        this.activeVersion() || this.version(),
      );
      if (runId !== this.searchRunId) return;
      this.allResults.set(localized);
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
      if (runId !== this.searchRunId || hits.length >= MAX_RESULTS) break;
      try {
        const verses = await this.releases.getJson<BibleVerse[]>(
          `bibles/${this.activeVersion() || this.version()}/${book.bookNumber}/${ch}.json`,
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
            if (hits.length >= MAX_RESULTS) break;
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
      this.allResults.set(hits);
    }
    this.searching.set(false);
  }
}

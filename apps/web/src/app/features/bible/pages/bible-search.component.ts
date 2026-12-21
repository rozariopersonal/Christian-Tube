import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { SearchLayoutComponent } from '../../../shared/ui/search-layout.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ScriptureRefParserService, canonicalBookName } from '../../books/services/scripture-ref-parser.service';
import {
  BibleVersionPickerComponent,
} from '../../../shared/ui/bible-version-picker.component';
import { BIBLE_VERSIONS, BOOK_ABBREVS, BibleBook } from '../models/bible.model';
import { BibleService } from '../services/bible.service';

interface BibleSearchHit {
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  endVerse?: number | null;
  kind?: 'verse' | 'passage';
  reference?: string;
  text: string;
}

type SearchScope = 'book' | 'ot' | 'nt' | 'all';
const BIBLE_RECENTS_KEY = 'ct_web_bible_search_recents_v1';

@Component({
  selector: 'app-bible-search-page',
  standalone: true,
  imports: [SearchLayoutComponent, SearchRecentsComponent, RouterLink, BibleVersionPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-search-layout
      class="bible-search-page max-width-box"
      label="Search Bible"
      placeholder="Verse, topic, or reference..."
      [value]="query()"
      [docked]="activeQuery().length > 0"
      (valueChange)="query.set($event)"
      (submitted)="submitQuery()"
      (cleared)="clearSearch()"
    >
      <div search-controls>
        @if (filtersVisible()) {
          <div class="scope-row" role="group" aria-label="Bible search scope">
            @for (s of scopes; track s.id) {
              <button
                type="button"
                class="pill-chip"
                [attr.aria-pressed]="scope() === s.id"
                [attr.aria-label]="s.id === 'book' ? 'Current book: ' + currentBookName() : s.label"
                (click)="selectScope(s.id)"
              >
                {{ s.id === 'book' ? currentBookName() : s.label }}
              </button>
            }
            <app-bible-version-picker
              contextKey="bible-search"
              [maxSelections]="1"
              (selectionChanged)="onVersionChange($event.primary)"
            />
          </div>

        }
      </div>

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
      } @else {
        @if (directRef(); as ref) {
          <a
            class="ref-jump-card"
            [routerLink]="['/bible', bible.version(), ref.bookNumber, ref.chapter, ref.startVerse]"
          >
            <span class="material-symbols-rounded" aria-hidden="true">menu_book</span>
            <div>
              <strong>Go to {{ refLabel(ref.bookNumber, ref.chapter, ref.startVerse) }}</strong>
              <p class="muted">Open passage directly in {{ versionLabel(bible.version()) }}</p>
            </div>
            <span class="material-symbols-rounded arrow" aria-hidden="true">arrow_forward</span>
          </a>
        }

        @if (searching()) {
          <div class="status-msg" role="status" aria-busy="true">
            <span class="spinner" aria-hidden="true"></span>
            <span>Searching {{ scope() === 'book' ? currentBookName() : 'Bible' }}...</span>
          </div>
        } @else if (searched() && results().length === 0 && !directRef()) {
          <div class="status-msg empty-status" role="status">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
            <span>No verses matched "{{ activeQuery() }}".</span>
          </div>
        } @else if (results().length > 0) {
          <div class="search-ai-action">
            <button type="button" class="pill-chip active" (click)="askAiAboutResults()">
              <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
              Ask AI about these verses
            </button>
          </div>
          <div class="results-meta">
            <p class="results-count" role="status">
              {{ results().length }}{{ results().length >= maxResults ? '+' : '' }}
              {{ results().length === 1 ? 'result' : 'results' }} for "{{ activeQuery() }}"
            </p>
            @if (translating()) {
              <span class="translating-badge" role="status" aria-busy="true">
                <span class="spinner small" aria-hidden="true"></span>
                Updating version...
              </span>
            }
          </div>
          @if (offlineFallback()) {
            <p class="fallback-notice" role="status">
              Offline mode — showing local matches in {{ versionLabel(bible.version()) }}.
            </p>
          }
          <div class="results-list" role="list" aria-label="Bible search results">
            @for (hit of results(); track $index) {
              <a
                class="result-row"
                role="listitem"
                [routerLink]="['/bible', bible.version(), hit.bookNumber, hit.chapter, hit.verse]"
              >
                <div class="res-head">
                  <span class="res-ref">
                    {{ hit.reference || (hit.bookName + ' ' + hit.chapter + ':' + hit.verse) }}
                  </span>
                  @if (hit.kind === 'passage') {
                    <span class="res-kind-pill">Passage</span>
                  }
                </div>
                <p class="res-text">{{ hit.text }}</p>
              </a>
            }
          </div>
        }
      }
    </app-search-layout>
  `,
  styles: [
    `
      .bible-search-page {
        padding-top: 18px;
        padding-bottom: 48px;
      }

      .ref-jump-card + * { margin-block-start: 14px; }

      .scope-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .scope-row .pill-chip {
        min-block-size: var(--search-control-height);
        max-inline-size: 100%;
        height: auto;
        overflow-wrap: anywhere;
        white-space: normal;
      }

      .ref-jump-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 16px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
        color: var(--on-surface);
      }

      .ref-jump-card:focus-visible,
      .result-row:focus-visible,
      .scope-row .pill-chip:focus-visible,
      .search-ai-action .pill-chip:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .ref-jump-card .arrow {
        margin-left: auto;
      }

      .results-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .results-count {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .translating-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-text);
      }

      .fallback-notice {
        margin: 6px 0 0;
        padding: 6px 12px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .search-ai-action {
        margin-block: 8px;
      }

      .results-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .result-row {
        display: block;
        padding: 14px 16px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        transition: border-color 140ms ease;
      }

      @media (hover: hover) {
        .result-row:hover {
          border-color: var(--accent);
        }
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
        font-size: 13px;
        font-weight: 700;
        color: var(--accent-text);
      }

      .res-kind-pill {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .res-text {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: var(--on-surface);
        overflow-wrap: anywhere;
      }

      .status-msg {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        text-align: center;
        padding: 36px 20px;
        color: var(--on-surface-muted);
      }

      .empty-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .spinner {
        width: 22px;
        height: 22px;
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

      .muted {
        margin: 2px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class BibleSearchPageComponent implements OnInit {
  readonly bible = inject(BibleService);
  private readonly aiSearch = inject(AiSearchLauncherService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly parser = inject(ScriptureRefParserService);
  private readonly destroyRef = inject(DestroyRef);

  readonly bookFilter = signal<number | null>(null);
  readonly currentBookNumber = computed(() => this.bookFilter() ?? this.bible.bookNumber());
  readonly currentBookName = computed(() => {
    const number = this.currentBookNumber();
    const loaded = this.bible.books().find((book) => book.bookNumber === number)?.name.trim();
    return (loaded && loaded !== `Book ${number}` ? loaded : undefined) ??
      canonicalBookName(number) ?? 'Current Book';
  });

  readonly scopes: readonly { id: SearchScope; label: string }[] = [
    { id: 'all', label: 'Entire Bible' },
    { id: 'ot', label: 'Old Testament' },
    { id: 'nt', label: 'New Testament' },
    { id: 'book', label: 'Current Book' },
  ];

  readonly query = signal<string>('');
  readonly activeQuery = signal<string>('');
  private readonly recents = signal<string[]>(this.readRecents());
  readonly matchingRecents = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.recents().filter((recent) => !term || recent.toLowerCase().includes(term));
  });
  readonly showsRecents = computed(() =>
    !this.activeQuery() || (this.query().trim() !== this.activeQuery() && this.matchingRecents().length > 0),
  );
  readonly filtersVisible = signal(false);

  readonly scope = signal<SearchScope>('all');
  readonly searching = signal<boolean>(false);
  readonly translating = signal<boolean>(false);
  readonly searched = signal<boolean>(false);
  readonly offlineFallback = signal<boolean>(false);
  readonly results = signal<BibleSearchHit[]>([]);
  readonly directRef = signal<{
    bookNumber: number;
    chapter: number;
    startVerse: number;
  } | null>(null);
  readonly showVersionPicker = signal<boolean>(false);
  readonly maxResults = 60;

  private searchRunId = 0;
  private rawResults: BibleSearchHit[] = [];
  private booksReady: Promise<unknown> = Promise.resolve();

  constructor() {
    this.destroyRef.onDestroy(() => { this.searchRunId++; });
  }

  ngOnInit(): void {
    let initialized = false;
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      const raw = (qp.get('q') ?? '').trim();
      const q = raw.length >= 2 ? raw : '';
      const rawVersion = (qp.get('version') ?? '').trim().toLowerCase();
      const validVersion =
        rawVersion && BIBLE_VERSIONS.some((v) => v.id === rawVersion) ? rawVersion : '';
      const resolvedBook = this.resolveBookParam(qp.get('book'));
      const rawScope = qp.get('scope');
      const scope: SearchScope =
        rawScope === 'book' || rawScope === 'ot' || rawScope === 'nt' || rawScope === 'all'
          ? rawScope
          : resolvedBook !== null
            ? 'book'
            : 'all';

      const prevBook = this.bookFilter();
      const bookChanged = resolvedBook !== prevBook;
      this.bookFilter.set(resolvedBook);

      const needsVersionLoad =
        !!validVersion &&
        validVersion !== this.bible.version().toLowerCase() &&
        typeof this.bible.loadVersion === 'function';

      if (needsVersionLoad) {
        this.booksReady = this.bible
          .loadVersion(validVersion, resolvedBook ?? this.bible.bookNumber(), this.bible.chapter())
          .catch(() => undefined);
      } else if (!initialized && this.bible.books().length === 0) {
        this.booksReady = this.bible
          .loadChapter(resolvedBook ?? this.bible.bookNumber(), this.bible.chapter())
          .catch(() => undefined);
      }

      const previous = this.activeQuery();
      if (!initialized || q !== previous) this.query.set(raw);
      initialized = true;
      if (q !== previous || scope !== this.scope() || bookChanged || needsVersionLoad) {
        this.applySearch(q, scope);
      }
    });
  }

  private resolveBookParam(raw: string | null): number | null {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return null;
    if (typeof this.bible.resolveBookNumber === 'function') {
      return this.bible.resolveBookNumber(trimmed);
    }
    const num = Number(trimmed);
    if (Number.isInteger(num) && num >= 1 && num <= 66) return num;
    const abbrevIdx = BOOK_ABBREVS.indexOf(trimmed.toUpperCase());
    return abbrevIdx > 0 ? abbrevIdx : null;
  }

  submitQuery(): void {
    const q = this.query().trim();
    if (q.length === 1) return;
    if (!q) {
      if (this.activeQuery()) this.clearSearch();
      return;
    }
    this.query.set(q);
    this.writeRecents([q, ...this.recents().filter((term) => term.toLowerCase() !== q.toLowerCase())]);
    this.applySearch(q, this.scope());
    this.updateSearchUrl(q, this.scope());
  }

  askAiAboutResults(): void {
    const userQuery = this.activeQuery().trim();
    const references = this.results().map((hit) =>
      hit.reference || `${hit.bookName} ${hit.chapter}:${hit.verse}${hit.endVerse ? `-${hit.endVerse}` : ''}`);
    if (userQuery && references.length) this.aiSearch.launchBibleSearch({ userQuery, references });
  }

  submitRecent(term: string): void {
    this.query.set(term);
    this.submitQuery();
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
        ? stored.filter((term): term is string => typeof term === 'string' && !!term.trim()).slice(0, 8)
        : [];
    } catch {
      return [];
    }
  }

  private writeRecents(terms: string[]): void {
    const next = terms.slice(0, 8);
    this.recents.set(next);
    try { localStorage.setItem(BIBLE_RECENTS_KEY, JSON.stringify(next)); } catch {
      // Searches remain available for this page even when storage is disabled.
    }
  }

  clearSearch(): void {
    this.query.set('');
    this.applySearch('', this.scope());
    this.updateSearchUrl('', this.scope());
  }

  selectScope(scope: SearchScope): void {
    if (scope === this.scope()) return;
    const q = this.activeQuery();
    this.applySearch(q, scope);
    if (q) this.updateSearchUrl(q, scope);
  }

  private updateSearchUrl(q: string, scope: SearchScope): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: q || null, scope },
      queryParamsHandling: 'merge',
    });
  }

  private applySearch(q: string, scope: SearchScope): void {
    const requestId = ++this.searchRunId;
    this.scope.set(scope);
    this.activeQuery.set(q);
    this.rawResults = [];
    this.results.set([]);
    this.directRef.set(null);
    this.offlineFallback.set(false);
    this.translating.set(false);
    this.searched.set(!!q);
    this.searching.set(!!q);
    if (!q) this.filtersVisible.set(false);
    if (q) {
      void this.booksReady.then(() => {
        if (requestId === this.searchRunId) void this.executeSearch(q, scope);
      });
    }
  }

  async onVersionChange(versionId: string): Promise<void> {
    this.showVersionPicker.set(false);
    const runId = this.searchRunId;
    if (this.rawResults.length > 0) this.translating.set(true);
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
        if (runId === this.searchRunId) this.results.set(resolved);
      } else if (this.activeQuery().length >= 2 && runId === this.searchRunId) {
        void this.executeSearch(this.activeQuery(), this.scope());
      }
    } finally {
      if (runId === this.searchRunId) this.translating.set(false);
    }
  }

  versionLabel(id: string): string {
    return (
      BIBLE_VERSIONS.find((v) => v.id === id)?.label ?? id.toUpperCase()
    );
  }

  refLabel(bookNum: number, ch: number, verse: number): string {
    const name =
      this.bible.books().find((b) => b.bookNumber === bookNum)?.name ??
      canonicalBookName(bookNum) ?? `Book ${bookNum}`;
    return `${name} ${ch}:${verse}`;
  }

  private finishSearch(): void {
    this.searching.set(false);
    this.filtersVisible.set(true);
  }

  private async executeSearch(raw: string, scope: SearchScope): Promise<void> {
    const runId = ++this.searchRunId;
    const trimmed = raw.trim();
    this.activeQuery.set(trimmed);

    const parsed = this.parser.parseSearchQuery(trimmed);
    this.directRef.set(
      parsed
        ? {
            bookNumber: parsed.bookNumber,
            chapter: parsed.chapter,
            startVerse: parsed.startVerse,
          }
        : null,
    );

    this.searching.set(true);
    this.searched.set(true);
    this.offlineFallback.set(false);
    this.rawResults = [];
    this.results.set([]);

    let remoteSucceeded = false;
    try {
      const remote = await this.bible.searchSemantic(trimmed, 50);
      if (runId !== this.searchRunId) return;
      remoteSucceeded = true;

      const currentBookNum = this.currentBookNumber();
      const mapped: BibleSearchHit[] = [];
      for (const item of remote.results || []) {
        if (item.bookNumber == null || item.chapter == null || item.verse == null) {
          continue;
        }
        if (scope === 'book' && item.bookNumber !== currentBookNum) continue;
        if (scope === 'ot' && item.bookNumber > 39) continue;
        if (scope === 'nt' && item.bookNumber < 40) continue;

        const bookName =
          item.bookName ??
          this.bible.books().find((b) => b.bookNumber === item.bookNumber)?.name ??
          `Book ${item.bookNumber}`;
        mapped.push({
          bookNumber: item.bookNumber,
          bookName,
          chapter: item.chapter,
          verse: item.verse,
          endVerse: item.endVerse ?? null,
          kind: item.kind,
          reference: item.reference,
          text: item.text,
        });
      }

      if (mapped.length > 0) {
        this.rawResults = mapped;
        const localized = await this.bible.resolveSearchHitsInVersion(
          mapped,
          this.bible.version(),
        );
        if (runId !== this.searchRunId) return;
        this.results.set(localized);
        this.finishSearch();
        return;
      }

      // If semantic search succeeded with 0 relevant hits above threshold for broad scopes,
      // don't download hundreds of chapters for client-side substring scanning.
      if (remoteSucceeded && scope !== 'book') {
        this.finishSearch();
        return;
      }
    } catch {
      // Fall back to local CDN chapter scan when offline or backend unreachable
    }

    const books = this.targetBooks(scope);
    const q = trimmed.toLowerCase();
    const hits: BibleSearchHit[] = [];

    const tasks: { book: BibleBook; ch: number }[] = [];
    for (const book of books) {
      for (let ch = 1; ch <= book.chapters; ch++) {
        tasks.push({ book, ch });
      }
    }

    const batchSize = 6;
    for (let i = 0; i < tasks.length; i += batchSize) {
      if (runId !== this.searchRunId || hits.length >= this.maxResults) break;
      const slice = tasks.slice(i, i + batchSize);
      const batchVerses = await Promise.all(
        slice.map(async ({ book, ch }) => {
          try {
            const verses = await this.bible.fetchChapterVerses(
              this.bible.version(),
              book.bookNumber,
              ch,
              true,
            );
            return { book, ch, verses };
          } catch {
            return { book, ch, verses: [] };
          }
        }),
      );

      for (const { book, ch, verses } of batchVerses) {
        for (const v of verses) {
          if (v.text.toLowerCase().includes(q)) {
            hits.push({
              bookNumber: book.bookNumber,
              bookName: book.name,
              chapter: ch,
              verse: v.verse,
              text: v.text,
            });
            if (hits.length >= this.maxResults) break;
          }
        }
        if (hits.length >= this.maxResults) break;
      }

      if (runId === this.searchRunId) {
        this.results.set([...hits]);
      }
    }

    if (runId === this.searchRunId) {
      this.offlineFallback.set(!remoteSucceeded);
      this.results.set(hits);
      this.finishSearch();
    }
  }

  private targetBooks(scope: SearchScope): BibleBook[] {
    const all = this.bible.books();
    if (scope === 'ot') return all.filter((b) => b.bookNumber <= 39);
    if (scope === 'nt') return all.filter((b) => b.bookNumber >= 40);
    if (scope === 'all') return all;
    const targetNum = this.currentBookNumber();
    const matched = all.find((b) => b.bookNumber === targetNum);
    return [matched ?? this.bible.currentBook()];
  }
}

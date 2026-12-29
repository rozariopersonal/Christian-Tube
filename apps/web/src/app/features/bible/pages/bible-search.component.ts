import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { SearchLayoutComponent } from '../../../shared/ui/search-layout.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ScriptureRefParserService,
  canonicalBookName,
} from '../../books/services/scripture-ref-parser.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { BIBLE_VERSIONS, BibleBook } from '../models/bible.model';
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

const BIBLE_RECENTS_KEY = 'ct_web_bible_search_recents_v1';
const MAX_RECENTS = 20;

@Component({
  selector: 'app-bible-search-page',
  standalone: true,
  imports: [SearchLayoutComponent, SearchRecentsComponent, RouterLink, BibleVersionPickerComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bible-search-page max-width-box">
      <div class="search-header">
        <h1 class="search-title">Search Bible</h1>
        <app-bible-version-picker
          contextKey="bible-search"
          [maxSelections]="1"
          [alignRight]="true"
          (selectionChanged)="onVersionChange($event.primary)"
        />
      </div>

      <app-search-layout
        label="Search Bible"
        placeholder="Search verses, topics, or a passage"
        [value]="query()"
        [docked]="true"
        [inlineSubmitIcon]="true"
        [autofocus]="!activeQuery()"
        (valueChange)="onQueryEdited($event)"
        (submitted)="submitQuery()"
        (cleared)="clearSearch()"
      >
        @if (!showResults()) {
          @if (matchingRecents().length > 0) {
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
        } @else if (searching()) {
          <div class="status-msg" role="status" aria-busy="true" aria-label="Searching Bible">
            <span class="spinner" aria-hidden="true"></span>
          </div>
        } @else if (searched() && results().length === 0 && !directRef()) {
          <div class="status-msg empty-status" role="status">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
            <span>No matching verses found for "{{ activeQuery() }}"</span>
          </div>
        } @else {
          @if (directRef(); as ref) {
            <a
              class="ref-jump-card"
              [routerLink]="['/bible', selectedVersion(), ref.bookNumber, ref.chapter, ref.startVerse]"
            >
              <span class="ref-jump-badge" aria-hidden="true">
                <span class="material-symbols-rounded">menu_book</span>
              </span>
              <div class="ref-jump-copy">
                <strong>Go to {{ refLabel(ref.bookNumber, ref.chapter, ref.startVerse) }}</strong>
                <p class="muted">Open passage directly</p>
              </div>
              <span class="material-symbols-rounded arrow" aria-hidden="true">chevron_right</span>
            </a>
          }

          @if (results().length > 0) {
            <div class="search-ai-action">
              <ca-button
                variant="filled"
                size="sm"
                leadingIcon="auto_awesome"
                label="Ask AI about these verses"
                (clicked)="askAiAboutResults()"
              />
            </div>
            @if (!directRef()) {
              <div class="results-meta">
                <p class="results-count" role="status">
                  {{ results().length }} {{ results().length === 1 ? 'result' : 'results' }} for “{{ activeQuery() }}”
                </p>
                @if (translating()) {
                  <span class="translating-spinner" role="status" aria-busy="true" aria-label="Updating version">
                    <span class="spinner small" aria-hidden="true"></span>
                  </span>
                }
              </div>
            }
            <div class="results-list" role="list" aria-label="Bible search results">
              @for (hit of results(); track $index) {
                <a
                  class="result-row"
                  role="listitem"
                  [routerLink]="['/bible', selectedVersion(), hit.bookNumber, hit.chapter, hit.verse]"
                >
                  <div class="res-head">
                    <span class="res-ref">
                      {{ hit.reference || (hit.bookName + ' ' + hit.chapter + ':' + hit.verse) }}
                    </span>
                    @if (isPassage(hit)) {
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
    </div>
  `,
  styles: [
    `
      .bible-search-page {
        padding-top: 18px;
        padding-bottom: 48px;
      }

      .search-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        max-inline-size: 1080px;
        margin: 0 auto 12px;
        min-inline-size: 0;
      }

      .search-title {
        margin: 0;
        font-size: var(--text-title-lg, 22px);
        line-height: 1.25;
        font-weight: 700;
        color: var(--on-surface);
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ref-jump-card + * {
        margin-block-start: 14px;
      }

      .ref-jump-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        margin-block-end: 12px;
      }

      .ref-jump-badge {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border-radius: 10px;
        background-color: var(--accent);
        color: var(--on-accent);
        flex-shrink: 0;
      }

      .ref-jump-badge .material-symbols-rounded {
        font-size: 20px;
      }

      .ref-jump-copy {
        min-inline-size: 0;
        flex: 1;
      }

      .ref-jump-card:focus-visible,
      .result-row:focus-visible,
      .search-ai-action .pill-chip:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .ref-jump-card .arrow {
        margin-left: auto;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .results-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-block-end: 8px;
      }

      .results-count {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .translating-spinner {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
      }

      .search-ai-action {
        margin-block: 0 12px;
      }

      .results-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .result-row {
        display: block;
        padding: 14px;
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
        margin-bottom: 6px;
        min-inline-size: 0;
      }

      .res-ref {
        display: block;
        font-size: 13px;
        font-weight: 700;
        color: var(--accent-text);
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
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
        line-height: 1.45;
        color: var(--on-surface);
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .status-msg {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        text-align: center;
        padding: 36px 20px;
        color: var(--on-surface-muted);
      }

      .empty-icon {
        font-size: 48px;
        color: var(--on-surface-disabled, var(--on-surface-muted));
      }

      .spinner {
        width: 24px;
        height: 24px;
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
  private readonly searchLayout = viewChild(SearchLayoutComponent);

  readonly selectedVersion = signal<string>(this.bible.version());
  readonly query = signal<string>('');
  readonly activeQuery = signal<string>('');
  readonly editing = signal<boolean>(false);
  private readonly recents = signal<string[]>(this.readRecents());

  readonly isTyping = computed(() => this.query().trim().length > 0);
  readonly matchingRecents = computed(() => {
    const term = this.query().trim().toLowerCase();
    return term
      ? this.recents().filter((recent) => recent.toLowerCase().startsWith(term))
      : this.recents();
  });
  readonly showResults = computed(
    () => (this.searched() || this.results().length > 0) && !this.editing(),
  );

  readonly searching = signal<boolean>(false);
  readonly translating = signal<boolean>(false);
  readonly searched = signal<boolean>(false);
  readonly results = signal<BibleSearchHit[]>([]);
  readonly directRef = signal<{
    bookNumber: number;
    chapter: number;
    startVerse: number;
  } | null>(null);
  readonly maxResults = 50;

  private searchRunId = 0;
  private rawResults: BibleSearchHit[] = [];

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.searchRunId++;
    });
  }

  ngOnInit(): void {
    let initialized = false;
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      const raw = (qp.get('q') ?? '').trim();
      const rawVersion = (qp.get('version') ?? '').trim().toLowerCase();
      const validVersion =
        rawVersion && BIBLE_VERSIONS.some((v) => v.id === rawVersion) ? rawVersion : '';

      if (validVersion && validVersion !== this.selectedVersion()) {
        this.selectedVersion.set(validVersion);
      }

      const previous = this.activeQuery();
      if (!initialized || raw !== previous) {
        this.query.set(raw);
        this.editing.set(false);
      }
      initialized = true;
      if (raw !== previous) {
        this.applySearch(raw);
      }
    });
  }

  onQueryEdited(value: string): void {
    this.query.set(value);
    this.editing.set(true);
  }

  submitQuery(): void {
    const q = this.query().trim();
    if (!q) {
      if (this.activeQuery()) this.clearSearch();
      return;
    }
    this.query.set(q);
    this.editing.set(false);
    this.writeRecents([
      q,
      ...this.recents().filter((term) => term.toLowerCase() !== q.toLowerCase()),
    ]);
    this.applySearch(q);
    this.updateSearchUrl(q);
  }

  askAiAboutResults(): void {
    const userQuery = this.activeQuery().trim();
    const references = this.results().map(
      (hit) =>
        hit.reference ||
        `${hit.bookName} ${hit.chapter}:${hit.verse}${hit.endVerse ? `-${hit.endVerse}` : ''}`,
    );
    if (userQuery && references.length) {
      this.aiSearch.launchBibleSearch({ userQuery, references });
    }
  }

  submitRecent(term: string): void {
    this.query.set(term);
    this.submitQuery();
  }

  fillRecent(term: string): void {
    this.query.set(term);
    this.editing.set(true);
    this.searchLayout()?.focus();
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
      // Searches remain available for this page even when storage is disabled.
    }
  }

  clearSearch(): void {
    this.query.set('');
    this.editing.set(false);
    this.applySearch('');
    this.updateSearchUrl('');
    this.searchLayout()?.focus();
  }

  private updateSearchUrl(q: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: q || null },
      queryParamsHandling: 'merge',
    });
  }

  private applySearch(q: string): void {
    const requestId = ++this.searchRunId;
    this.activeQuery.set(q);
    this.rawResults = [];
    this.results.set([]);
    this.directRef.set(null);
    this.translating.set(false);
    this.searched.set(!!q);
    this.searching.set(!!q);
    if (q && requestId === this.searchRunId) {
      void this.executeSearch(q);
    }
  }

  async onVersionChange(versionId: string): Promise<void> {
    const clean = versionId.trim().toLowerCase();
    if (!clean || clean === this.selectedVersion()) return;
    this.selectedVersion.set(clean);
    const runId = this.searchRunId;
    if (this.rawResults.length > 0) this.translating.set(true);
    try {
      if (this.rawResults.length > 0) {
        const resolved = await this.bible.resolveSearchHitsInVersion(
          this.rawResults,
          clean,
        );
        if (runId === this.searchRunId) this.results.set(resolved);
      }
    } finally {
      if (runId === this.searchRunId) this.translating.set(false);
    }
  }

  isPassage(hit: BibleSearchHit): boolean {
    return hit.kind === 'passage' || (hit.endVerse != null && hit.endVerse > hit.verse);
  }

  refLabel(bookNum: number, ch: number, verse: number): string {
    const name =
      this.bible.books().find((b) => b.bookNumber === bookNum)?.name ??
      canonicalBookName(bookNum) ??
      `Book ${bookNum}`;
    return `${name} ${ch}:${verse}`;
  }

  private async executeSearch(raw: string): Promise<void> {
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
    this.rawResults = [];
    this.results.set([]);

    let remoteSucceeded = false;
    try {
      const remote = await this.bible.searchSemantic(trimmed, this.maxResults);
      if (runId !== this.searchRunId) return;
      remoteSucceeded = true;

      const mapped: BibleSearchHit[] = [];
      for (const item of remote.results || []) {
        if (item.bookNumber == null || item.chapter == null || item.verse == null) {
          continue;
        }
        const bookName =
          item.bookName ??
          this.bible.books().find((b) => b.bookNumber === item.bookNumber)?.name ??
          canonicalBookName(item.bookNumber) ??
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
          this.selectedVersion(),
        );
        if (runId !== this.searchRunId) return;
        this.results.set(localized);
      }
      this.searching.set(false);
      return;
    } catch {
      // Fall back to local CDN chapter scan when offline or backend unreachable
    }

    if (remoteSucceeded || runId !== this.searchRunId) return;

    const books: BibleBook[] = this.bible.books();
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
              this.selectedVersion(),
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
      this.results.set(hits);
      this.searching.set(false);
    }
  }
}

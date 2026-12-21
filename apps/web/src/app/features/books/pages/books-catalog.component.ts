import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { BookCardComponent } from '../components/book-card.component';
import { BookCatalogItem, BookReadingProgress } from '../models/book.model';
import { BooksService } from '../services/books.service';

const KEY_VIEW_BY_SUBJECTS = 'books_catalog_view_by_subjects';

interface SubjectShelf {
  subject: string;
  books: BookCatalogItem[];
}

@Component({
  selector: 'app-books-catalog',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    LanguageDropdownComponent,
    BookCardComponent,
    CaSkeletonComponent,
    CaErrorStateComponent,
    CaEmptyStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="books-page max-width-box">
      <header class="page-head">
        <div class="page-title-group">
          <h1 class="font-display">Books Library</h1>
          @if (!booksService.loading() && booksService.catalog().length > 0) {
            <p class="page-subtitle">{{ bookCountLabel() }}</p>
          }
        </div>

        <div class="header-filters">
          @if (screen.isCompact()) {
            <div class="search-box">
              <span class="material-symbols-rounded">search</span>
              <input
                type="search"
                placeholder="Search books, authors, or subjects..."
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
              />
            </div>
          }

          <button
            type="button"
            class="pill-chip icon-chip"
            [class.active]="viewBySubjects()"
            [attr.aria-pressed]="viewBySubjects()"
            (click)="toggleViewBySubjects()"
          >
            <span class="material-symbols-rounded chip-icon" aria-hidden="true">
              {{ viewBySubjects() ? 'view_agenda' : 'grid_view' }}
            </span>
            <span>By subject</span>
          </button>

          <button
            type="button"
            class="pill-chip icon-chip refresh-btn"
            aria-label="Refresh books catalog"
            [disabled]="booksService.loading()"
            (click)="refreshCatalog()"
          >
            <span
              class="material-symbols-rounded chip-icon"
              [class.spinning]="booksService.loading()"
              aria-hidden="true"
            >
              refresh
            </span>
            <span>Refresh</span>
          </button>

          <div class="lang-strip">
            <button
              type="button"
              class="pill-chip"
              [class.active]="isAllQuickSelected()"
              (click)="selectAllQuickLanguages()"
            >
              All
            </button>
            @for (code of quickLanguages(); track code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedLanguages().includes(code)"
                (click)="selectLanguageChip(code)"
              >
                {{ langLabel(code) }}
              </button>
            }
          </div>

          <app-language-dropdown
            [selectedLanguages]="selectedLanguages()"
            [availableLanguages]="languages()"
            [itemCounts]="languageCounts()"
            itemNoun="books"
            headerTitle="Book Languages"
            (languagesChange)="selectedLanguages.set($event)"
          />
        </div>
      </header>

      <div class="subject-strip">
        @for (subj of subjects(); track subj) {
          <button
            type="button"
            class="pill-chip"
            [class.active]="selectedSubject() === subj"
            (click)="selectedSubject.set(subj)"
          >
            {{ subj }}
          </button>
        }
      </div>

      @if (booksService.recentBooks().length > 0 && !search().trim()) {
        <section class="section">
          <h2 class="section-title">Continue Reading</h2>
          <div class="recent-row">
            @for (p of booksService.recentBooks().slice(0, 6); track p.bookId) {
              <a class="recent-card" [routerLink]="['/books', p.bookId]">
                @if (p.coverFile && !hasRecentCoverFailed(p.bookId)) {
                  <img
                    class="recent-cover"
                    [src]="booksService.coverUrl(p.coverFile)"
                    [alt]="p.title"
                    loading="lazy"
                    (error)="onRecentCoverError($event, p.coverFile, p.bookId)"
                  />
                } @else {
                  <div class="recent-cover recent-cover-fallback" aria-hidden="true">
                    <span class="material-symbols-rounded">menu_book</span>
                  </div>
                }
                <div class="recent-info">
                  <strong>{{ p.title }}</strong>
                  <span class="muted">
                    @if (p.author) {
                      {{ p.author }} ·
                    }
                    Ch. {{ p.chapterIndex }} / {{ p.totalChapters }}
                    @if (recentProgressPercent(p) !== null) {
                      · {{ recentProgressPercent(p) }}%
                    }
                  </span>
                  @if (recentProgressPercent(p); as pct) {
                    <div
                      class="recent-progress-track"
                      role="progressbar"
                      [attr.aria-valuenow]="pct"
                      aria-valuemin="0"
                      aria-valuemax="100"
                    >
                      <div
                        class="recent-progress-fill"
                        [style.width.%]="pct"
                      ></div>
                    </div>
                  }
                </div>
              </a>
            }
          </div>
        </section>
      }

      @if (booksService.loading()) {
        <div class="books-grid skeleton-grid" aria-label="Loading books">
          @for (item of skeletonSlots; track item) {
            <div class="skeleton-card">
              <ca-skeleton preset="rect" width="100%" height="200px" />
              <ca-skeleton preset="text" />
            </div>
          }
        </div>
      } @else if (booksService.error()) {
        <ca-error-state
          title="Unable to load books library"
          [message]="booksService.error()!"
          retryLabel="Retry"
          (retry)="refreshCatalog()"
        />
      } @else if (filteredBooks().length === 0) {
        <ca-empty-state
          icon="menu_book"
          title="No books found"
          [description]="
            hasActiveFilters()
              ? 'Try adjusting your search, subject, or language filters.'
              : 'The books library is currently empty.'
          "
          [actionLabel]="hasActiveFilters() ? 'Clear filters' : undefined"
          (actionClick)="clearFilters()"
        />
      } @else if (showSubjectShelves()) {
        @for (shelf of subjectShelves(); track shelf.subject) {
          <section class="section subject-shelf">
            <div class="shelf-head">
              <h2 class="section-title">{{ shelf.subject }}</h2>
              <span class="muted">{{ shelf.books.length }}</span>
            </div>
            <div class="books-grid">
              @for (book of shelf.books; track book.id) {
                <app-book-card
                  [book]="book"
                  [progress]="booksService.progressMap()[book.id]"
                  [coverUrl]="book.coverFile ? booksService.coverUrl(book.coverFile) : null"
                />
              }
            </div>
          </section>
        }
      } @else {
        <div class="books-grid">
          @for (book of filteredBooks(); track book.id) {
            <app-book-card
              [book]="book"
              [progress]="booksService.progressMap()[book.id]"
              [coverUrl]="book.coverFile ? booksService.coverUrl(book.coverFile) : null"
            />
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .books-page {
        padding-top: 16px;
        padding-bottom: 32px;
        min-width: 0;
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }

      .page-title-group {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .page-head h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .page-subtitle {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .icon-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .chip-icon {
        font-size: 18px;
      }

      .spinning {
        animation: spin 0.9s linear infinite;
      }

      @keyframes spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      .header-filters {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
        max-width: 100%;
      }

      .search-box {
        flex: 1 1 200px;
        min-width: 0;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 42px;
        padding: 0 12px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .search-box:focus-within {
        border-color: var(--accent);
        outline: 2px solid var(--accent-soft);
        outline-offset: 1px;
      }

      .pill-chip:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .search-box input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
      }

      .lang-strip {
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        min-width: 0;
        max-width: 100%;
      }

      .subject-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding-bottom: 10px;
        margin-bottom: 10px;
        scrollbar-width: none;
      }

      .lang-strip::-webkit-scrollbar,
      .subject-strip::-webkit-scrollbar {
        display: none;
      }

      .section {
        margin-bottom: 24px;
      }

      .section-title {
        margin: 0 0 10px;
        font-size: 16px;
        font-weight: 700;
      }

      .recent-row {
        display: flex;
        gap: 14px;
        overflow-x: auto;
        padding: 2px 2px 8px;
        max-width: 100%;
        min-width: 0;
        scrollbar-width: thin;
      }

      .recent-card {
        flex: 0 0 min(240px, 84vw);
        display: flex;
        gap: 12px;
        padding: 12px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        align-items: center;
        text-decoration: none;
        color: inherit;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .recent-card:hover {
          border-color: color-mix(in srgb, var(--accent) 45%, var(--surface-border));
          box-shadow: var(--shadow-1);
          transform: translateY(-1px);
        }
      }

      .recent-card:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .recent-cover {
        width: 46px;
        height: 68px;
        object-fit: cover;
        border-radius: var(--radius-xs);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        flex-shrink: 0;
      }

      .recent-cover-fallback {
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        background: linear-gradient(145deg, var(--surface-elevated), var(--surface-variant));
      }

      .recent-cover-fallback .material-symbols-rounded {
        font-size: 22px;
      }

      .recent-info {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        font-size: 13px;
      }

      .recent-info strong {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .recent-progress-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        overflow: hidden;
        margin-top: 2px;
      }

      .recent-progress-fill {
        height: 100%;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        transition: width var(--dur-normal) var(--ease-standard);
      }

      .muted {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .shelf-head {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin-bottom: 10px;
      }

      .shelf-head .section-title {
        margin: 0;
      }

      .books-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(132px, 100%), 1fr));
        gap: 20px 14px;
      }

      .skeleton-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
    `,
  ],
})
export class BooksCatalogComponent implements OnInit {
  readonly booksService = inject(BooksService);
  readonly screen = inject(ScreenClassService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);

  readonly search = signal<string>('');
  readonly selectedLanguages = signal<string[]>(this.prefs.preferredLanguages());
  readonly selectedSubject = signal<string>('All');
  readonly viewBySubjects = signal<boolean>(this.readViewBySubjects());
  readonly failedRecentCovers = signal<ReadonlySet<string>>(new Set());
  readonly skeletonSlots = [1, 2, 3, 4, 5, 6];

  constructor() {
    effect(() => {
      this.selectedLanguages.set(this.prefs.preferredLanguages());
    });
  }

  toggleViewBySubjects(): void {
    const next = !this.viewBySubjects();
    this.viewBySubjects.set(next);
    try {
      localStorage.setItem(KEY_VIEW_BY_SUBJECTS, String(next));
    } catch {
      // ignore
    }
  }

  refreshCatalog(): void {
    void this.booksService.loadCatalog(true);
  }

  clearFilters(): void {
    this.search.set('');
    this.selectedSubject.set('All');
    this.selectedLanguages.set(['All']);
  }

  recentProgressPercent(progress: BookReadingProgress): number | null {
    if (!progress || progress.totalChapters <= 0) return null;
    return Math.round(
      Math.min(100, Math.max(0, (progress.chapterIndex / progress.totalChapters) * 100)),
    );
  }

  private readViewBySubjects(): boolean {
    try {
      return localStorage.getItem(KEY_VIEW_BY_SUBJECTS) === 'true';
    } catch {
      return false;
    }
  }

  readonly quickLanguages = computed(() => {
    const counts = this.languageCounts();
    const pref = this.prefs.preferredLanguages().filter((l) => l.toLowerCase() !== 'all');
    const sel = this.selectedLanguages().filter((l) => l.toLowerCase() !== 'all');
    return Array.from(new Set([...pref, ...sel])).filter(
      (code) => (counts[code] ?? 0) > 0,
    );
  });

  readonly isAllQuickSelected = computed(() => {
    const quick = this.quickLanguages();
    const sel = new Set(this.selectedLanguages());
    return quick.length > 0 && quick.every((c) => sel.has(c));
  });

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  hasRecentCoverFailed(bookId: string): boolean {
    return this.failedRecentCovers().has(bookId);
  }

  onRecentCoverError(event: Event, coverFile: string, bookId: string): void {
    const img = event.target as HTMLImageElement | null;
    if (!img) return;
    const urls = this.booksService.coverUrls(coverFile);
    const nextIdx = Number(img.dataset['fallbackIdx'] ?? '0') + 1;
    if (nextIdx < urls.length) {
      img.dataset['fallbackIdx'] = String(nextIdx);
      img.src = urls[nextIdx];
      return;
    }
    const next = new Set(this.failedRecentCovers());
    next.add(bookId);
    this.failedRecentCovers.set(next);
  }

  selectAllQuickLanguages(): void {
    const quick = this.quickLanguages();
    this.selectedLanguages.set(quick.length > 0 ? quick : ['All']);
  }

  selectLanguageChip(code: string): void {
    const cur = this.selectedLanguages().filter((l) => l.toLowerCase() !== 'all');
    const next = cur.includes(code)
      ? cur.filter((c) => c !== code)
      : [...cur, code];
    if (next.length === 0) {
      this.selectAllQuickLanguages();
    } else {
      this.selectedLanguages.set(next);
    }
  }

  readonly languageCounts = computed(() => {
    const counts: Record<string, number> = {
      All: this.booksService.catalog().length,
    };
    for (const b of this.booksService.catalog()) {
      const code = canonicalLanguageCode(b.lang);
      counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  });

  readonly languages = computed(() => {
    const counts = this.languageCounts();
    return Object.keys(counts)
      .filter((k) => k !== 'All')
      .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  });

  readonly subjects = computed(() => {
    const set = new Set<string>(['All']);
    for (const b of this.booksService.catalog()) {
      if (b.subject) set.add(b.subject);
    }
    return [...set];
  });

  readonly hasActiveFilters = computed(() => {
    const hasSearch = this.search().trim().length > 0;
    const hasSubject = this.selectedSubject() !== 'All';
    const langs = this.selectedLanguages();
    const hasLangFilter = langs.length > 0 && !langs.includes('All');
    return hasSearch || hasSubject || hasLangFilter;
  });

  readonly filteredBooks = computed(() => {
    const q = this.search().trim().toLowerCase();
    const selLangs = this.selectedLanguages();
    const allLangs = selLangs.length === 0 || selLangs.includes('All');
    const langSet = new Set(selLangs.map((l) => l.toLowerCase()));
    const subj = this.selectedSubject();
    return this.booksService.catalog().filter((b) => {
      if (!allLangs && !langSet.has(canonicalLanguageCode(b.lang).toLowerCase())) {
        return false;
      }
      if (subj !== 'All' && b.subject !== subj) return false;
      if (
        q &&
        !b.title.toLowerCase().includes(q) &&
        !b.author.toLowerCase().includes(q) &&
        !(b.subject ?? '').toLowerCase().includes(q) &&
        !(b.categories ?? []).some((c) => c.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  });

  readonly bookCountLabel = computed(() => {
    const catalog = this.booksService.catalog();
    const filtered = this.filteredBooks();
    const total = catalog.length;
    const shown = filtered.length;
    const noun = total === 1 ? 'Book' : 'Books';
    const base =
      shown !== total ? `${shown} of ${total} ${noun}` : `${total} ${noun}`;
    const pool = shown !== total ? filtered : catalog;
    const authors = Array.from(
      new Set(
        pool
          .map((b) => b.author?.trim())
          .filter((a): a is string => Boolean(a)),
      ),
    );
    return authors.length === 1 ? `${base} \u2022 ${authors[0]}` : base;
  });

  readonly showSubjectShelves = computed(
    () => this.viewBySubjects() && this.selectedSubject() === 'All',
  );

  readonly subjectShelves = computed<SubjectShelf[]>(() => {
    const groups = new Map<string, BookCatalogItem[]>();
    for (const book of this.filteredBooks()) {
      const key = book.subject?.trim() || 'General';
      const list = groups.get(key) ?? [];
      list.push(book);
      groups.set(key, list);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([subject, books]) => ({ subject, books }));
  });

  ngOnInit(): void {
    void this.booksService.loadCatalog();
    const unregister = this.headerSearch.register({
      placeholder: 'Search books, authors, or subjects...',
      onChange: (q) => this.search.set(q),
    });
    this.destroyRef.onDestroy(unregister);
  }
}

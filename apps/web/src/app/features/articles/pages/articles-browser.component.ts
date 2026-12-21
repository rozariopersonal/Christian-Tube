import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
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
import { Router, RouterLink } from '@angular/router';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { ArticlesService } from '../services/articles.service';
import { ArticleIndexEntry, formatArticleDate } from '../models/article.model';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { ArticleControlsComponent } from '../widgets/article-controls.component';
import { ArticleProgressComponent } from '../widgets/article-progress.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';

export interface ArticleYearGroup {
  year: string;
  count: number;
  items: ArticleIndexEntry[];
}

@Component({
  selector: 'app-articles-browser',
  standalone: true,
  imports: [CaEmptyStateComponent, CaErrorStateComponent,
    ArticleControlsComponent, ArticleProgressComponent, CaChipComponent,
    FormsModule,
    RouterLink,
    LanguageDropdownComponent,
    InfiniteScrollTriggerDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="articles-page max-width-box">
      <header class="page-head">
        <div class="title-block">
          <div class="title-row">
            <h1 class="font-display">Articles</h1>
            <button
              type="button"
              class="refresh-btn"
              aria-label="Refresh articles"
              title="Refresh articles"
              [disabled]="articlesService.loading()"
              (click)="articlesService.loadIndex(true)"
            >
              <span
                class="material-symbols-rounded"
                [class.is-spinning]="articlesService.loading()"
                aria-hidden="true"
                >refresh</span
              >
            </button>
          </div>
          <p class="page-subtitle">{{ summaryLabel() }}</p>
        </div>

        <div class="header-filters">
          @if (screen.isCompact()) {
            <div class="search-box">
              <span class="material-symbols-rounded" aria-hidden="true">search</span>
              <input
                type="search"
                aria-label="Search articles by title or date"
                placeholder="Search articles by title or date..."
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
              />
            </div>
          }

          <div class="lang-strip" role="group" aria-label="Filter by language">
            <button type="button" class="pill-chip" [class.active]="favourites()"
              [attr.aria-pressed]="favourites()" (click)="favourites.set(!favourites())">
              <span class="material-symbols-rounded" aria-hidden="true">favorite</span> Favourites
            </button>
            @for (code of quickLanguages(); track code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedLanguages().includes(code)"
                [attr.aria-pressed]="selectedLanguages().includes(code)"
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
            itemNoun="articles"
            headerTitle="Article Languages"
            (languagesChange)="selectedLanguages.set($event)"
          />
        </div>
      </header>
      @if (collections.guestAvailable()) {
        <div class="collection-filters">
          <span>Merge guest article collections?</span>
          <ca-chip label="Merge" variant="action" (clicked)="collections.mergeGuestCollections()" />
          <ca-chip label="Dismiss" variant="action" (clicked)="collections.dismissGuestMerge()" />
        </div>
      }
      <div class="status-filters" role="group" aria-label="Filter by reading status">
        @for (label of ['Read later', 'In progress', 'Completed']; track label) {
          <button type="button" class="pill-chip" [class.active]="filter() === label"
            [attr.aria-pressed]="filter() === label" (click)="filter.set(filter() === label ? '' : label)">{{ label }}</button>
        }
      </div>

      <div class="year-strip" role="group" aria-label="Filter by year">
        @for (y of years(); track y) {
          <button
            type="button"
            class="pill-chip"
            [class.active]="selectedYear() === y"
            [attr.aria-pressed]="selectedYear() === y"
            (click)="selectedYear.set(y)"
          >
            {{ y }}
          </button>
        }
      </div>

      @if (articlesService.loading() && articlesService.entries().length === 0) {
        <span class="sr-only" role="status">Loading articles</span>
        <div class="articles-grid" aria-busy="true" aria-hidden="true">
          @for (_ of skeletons; track $index) {
            <div class="article-card skeleton-card" aria-hidden="true">
              <div class="card-top">
                <span class="sk-pill"></span>
                <span class="sk-tag"></span>
              </div>
              <div class="sk-line"></div>
              <div class="sk-line short"></div>
            </div>
          }
        </div>
      } @else if (articlesService.error() && articlesService.entries().length === 0) {
        <ca-error-state title="Could not load articles" [message]="articlesService.error() ?? ''" (retry)="articlesService.loadIndex(true)" />
      } @else if (filteredArticles().length === 0) {
        <ca-empty-state
          icon="article"
          [title]="articlesService.entries().length === 0 ? 'No articles available.' : 'No articles match your filter.'"
          [actionLabel]="emptyActionLabel()"
          (actionClick)="clearFilters()"
        />
      } @else {
        @if (articlesService.error()) {
          <div class="refresh-error" role="alert">
            <span>{{ articlesService.error() }}</span>
          </div>
        }
        @if (search().trim()) {
          <ca-chip label="Ask AI about these articles" variant="action" leadingIcon="auto_awesome"
            (clicked)="askResults()" />
        }
        @for (group of visibleYearGroups(); track group.year) {
          <section class="year-group" [attr.aria-label]="group.year">
            <div class="year-heading">
              <h2>{{ group.year }}</h2>
              <span class="year-count">{{ group.count }}</span>
            </div>
            <div class="articles-grid">
              @for (item of group.items; track item.id + ':' + item.lang) {
                <article
                  class="article-card ca-interactive-card"
                  [class.ca-stagger-item]="$index < 8"
                  [style.--stagger-i]="$index"
                  (click)="onCardClick($event, item)"
                >
                  <app-article-progress [percent]="collections.get(collections.key(item.lang, item.id)).progress?.percent ?? 0" />
                  <div class="article-heading">
                    <a class="article-title" [routerLink]="['/article', item.id]" [queryParams]="{ lang: item.lang }">{{ item.title }}</a>
                  </div>
                  <div class="card-top">
                    <span class="date-badge">{{ formatDate(item.date) }}</span>
                    <app-article-controls
                      [articleKey]="collections.key(item.lang, item.id)"
                      (click)="$event.stopPropagation()"
                    />
                    <span class="lang-tag">{{ item.lang.toUpperCase() }}</span>
                  </div>
                </article>
              }
            </div>
          </section>
        }

        @if (filteredArticles().length > visibleLimit()) {
          <div
            class="load-more-wrap"
            appInfiniteScrollTrigger
            (triggered)="showMore()"
          ></div>
        }
      }
    </div>
  `,
  styles: [
    `
      .articles-page {
        padding-top: 16px;
        padding-bottom: 32px;
        min-width: 0;
      }
      .collection-filters { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:12px; }
      .status-filters { display:flex; justify-content:flex-start; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:12px; }
      .lang-strip .material-symbols-rounded { font-size:16px; vertical-align:middle; }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }

      .title-block {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .title-row {
        display: flex;
        align-items: center;
        gap: 8px;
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

      .refresh-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        padding: 0;
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--on-surface);
        cursor: pointer;
        transition: border-color var(--dur-fast) var(--ease-standard), color var(--dur-fast) var(--ease-standard);
      }

      .refresh-btn:active:not(:disabled) {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .refresh-btn:hover:not(:disabled) {
          border-color: var(--accent);
          color: var(--accent-text);
        }
      }

      .refresh-btn:focus-visible,
      .pill-chip:focus-visible,
      .article-title:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .refresh-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }

      .refresh-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .refresh-btn .is-spinning {
        animation: ca-spin 900ms linear infinite;
      }

      @keyframes ca-spin {
        to {
          transform: rotate(360deg);
        }
      }

      .refresh-error {
        margin-bottom: 12px;
        padding: 8px 12px;
        border-radius: var(--radius-md);
        background: var(--error-soft);
        color: var(--error);
        font-size: 13px;
      }

      .year-group {
        margin-top: 24px;
      }

      .year-group:first-of-type {
        margin-top: 8px;
      }

      .year-heading {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 12px;
      }

      .year-heading h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .year-count {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 20px;
        padding: 0 7px;
        border-radius: var(--radius-pill);
        background: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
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

      .year-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding-bottom: 10px;
        margin-bottom: 10px;
        scrollbar-width: none;
      }

      .lang-strip::-webkit-scrollbar {
        display: none;
      }

      .year-strip::-webkit-scrollbar {
        display: none;
      }

      .articles-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
        gap: 14px;
      }

      .article-card {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 8px 10px;
        padding: 14px 16px;
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .article-card > app-article-progress { grid-row:span 2; align-self:center; }
      .article-heading { display:flex; align-items:flex-start; min-width: 0; }

      .article-card:active {
        border-color: var(--accent);
        background-color: var(--surface-hover);
      }

      @media (hover: hover) {
        .article-card:hover {
          border-color: color-mix(in srgb, var(--accent) 45%, var(--surface-border));
          box-shadow: var(--shadow-1);
        }
      }

      .card-top {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .date-badge {
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .lang-tag {
        padding: 2px 7px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 11px;
        font-weight: 700;
      }

      .article-title {
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        line-height: 1.35;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .read-more {
        margin-top: auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-text);
      }

      .arrow {
        font-size: 16px;
      }

      .load-more-wrap {
        margin-top: 20px;
        display: flex;
        justify-content: center;
      }

      .status-msg {
        text-align: center;
        padding: 36px 0;
        color: var(--on-surface-muted);
      }

      .skeleton-card {
        pointer-events: none;
        min-height: 112px;
      }

      .sk-pill {
        width: 82px;
        height: 20px;
        border-radius: var(--radius-pill);
        background: var(--surface-variant);
      }

      .sk-tag {
        width: 30px;
        height: 16px;
        border-radius: var(--radius-sm);
        background: var(--surface-variant);
      }

      .sk-line {
        height: 15px;
        width: 88%;
        border-radius: var(--radius-sm);
        background: var(--surface-variant);
      }

      .sk-line.short {
        width: 55%;
      }

      @media (pointer: coarse) {
        .refresh-btn {
          min-width: var(--touch-min);
          min-height: var(--touch-min);
        }

        .pill-chip,
        .search-box {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class ArticlesBrowserComponent implements OnInit {
  readonly collections = inject(ArticleCollectionsService);
  private readonly ai = inject(AiSearchLauncherService);
  private readonly router = inject(Router);
  readonly filter = signal('');
  readonly favourites = signal(false);
  askResults(): void {
    this.ai.launchArticles(this.search(), this.filteredArticles().slice(0, 8).map(a => this.articlesService.articlePublicUrl(a.id, a.lang)));
  }
  readonly articlesService = inject(ArticlesService);
  readonly screen = inject(ScreenClassService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);

  readonly search = signal<string>('');
  readonly selectedLanguages = signal<string[]>(this.prefs.preferredLanguages());
  readonly selectedYear = signal<string>('All');
  readonly visibleLimit = signal<number>(60);
  readonly skeletons = Array.from({ length: 8 });
  readonly formatDate = formatArticleDate;

  constructor() {
    effect(() => {
      this.selectedLanguages.set(this.prefs.preferredLanguages());
    });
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
      All: this.articlesService.entries().length,
    };
    for (const a of this.articlesService.entries()) {
      const code = canonicalLanguageCode(a.lang);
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

  readonly years = computed(() => {
    const set = new Set<string>();
    for (const a of this.articlesService.entries()) {
      const y = a.year ?? (a.date ? Number(a.date.slice(0, 4)) : null);
      if (y && Number.isFinite(y)) {
        set.add(String(y));
      }
    }
    return ['All', ...[...set].sort((a, b) => Number(b) - Number(a))];
  });

  readonly summaryLabel = computed(() => {
    const count = this.filteredArticles().length;
    const noun = count === 1 ? 'article' : 'articles';
    const selLangs = this.selectedLanguages();
    const isAll = selLangs.length === 0 || selLangs.some((l) => l.toLowerCase() === 'all');
    const langText = isAll
      ? 'All'
      : selLangs.map((c) => this.langLabel(c)).join(', ');
    return `${count} ${noun} \u2022 ${langText}`;
  });

  readonly hasActiveSearch = computed(() => this.search().trim().length > 0);

  readonly hasNonSearchFilters = computed(() => {
    const selLangs = this.selectedLanguages();
    const langFiltered = selLangs.length > 0 && !selLangs.some((l) => l.toLowerCase() === 'all');
    return (
      this.selectedYear() !== 'All' ||
      this.filter() !== '' ||
      this.favourites() ||
      langFiltered
    );
  });

  readonly emptyActionLabel = computed<string | undefined>(() => {
    if (this.articlesService.entries().length === 0) return undefined;
    if (this.hasActiveSearch() && !this.hasNonSearchFilters()) return 'Clear search';
    if (this.hasActiveSearch() || this.hasNonSearchFilters()) return 'Clear filters';
    return undefined;
  });

  clearFilters(): void {
    this.search.set('');
    this.selectedYear.set('All');
    this.filter.set('');
    this.favourites.set(false);
    this.selectedLanguages.set(['All']);
    this.visibleLimit.set(60);
  }

  private articleYear(a: ArticleIndexEntry): string {
    const raw = a.year ?? (a.date ? Number(a.date.slice(0, 4)) : null);
    return raw && Number.isFinite(raw) ? String(raw) : 'Other';
  }

  readonly filteredArticles = computed(() => {
    const q = this.search().trim().toLowerCase();
    const selLangs = this.selectedLanguages();
    const allLangs = selLangs.length === 0 || selLangs.includes('All');
    const langSet = new Set(selLangs.map((l) => l.toLowerCase()));
    const yr = this.selectedYear();

    return this.articlesService.entries().filter((a) => {
      const s = this.collections.get(this.collections.key(a.lang, a.id));
      const f = this.filter();
      if (this.favourites() && !s.favourite) return false;
      if (f === 'Read later' && !s.later || f === 'Completed' && !s.completed ||
          f === 'In progress' && (!s.progress || s.progress.percent >= 100)) return false;
      if (
        !f && !this.favourites() &&
        !allLangs &&
        !langSet.has(canonicalLanguageCode(a.lang).toLowerCase())
      ) {
        return false;
      }
      if (yr !== 'All') {
        const entryYear = String(a.year ?? a.date?.slice(0, 4) ?? '');
        if (entryYear !== yr) return false;
      }
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !(a.date?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  });

  readonly visibleArticles = computed(() =>
    this.filteredArticles().slice(0, this.visibleLimit()),
  );

  readonly yearGroups = computed<ArticleYearGroup[]>(() => {
    const byYear = new Map<string, ArticleIndexEntry[]>();
    for (const a of this.filteredArticles()) {
      const y = this.articleYear(a);
      const list = byYear.get(y);
      if (list) list.push(a);
      else byYear.set(y, [a]);
    }
    return [...byYear.entries()]
      .sort(([a], [b]) => {
        if (a === 'Other') return 1;
        if (b === 'Other') return -1;
        return Number(b) - Number(a);
      })
      .map(([year, items]) => ({ year, count: items.length, items }));
  });

  readonly visibleYearGroups = computed<ArticleYearGroup[]>(() => {
    let remaining = this.visibleLimit();
    const result: ArticleYearGroup[] = [];
    for (const group of this.yearGroups()) {
      if (remaining <= 0) break;
      const items = group.items.slice(0, remaining);
      remaining -= items.length;
      result.push({ year: group.year, count: group.count, items });
    }
    return result;
  });

  ngOnInit(): void {
    void this.articlesService.loadIndex();
    const unregister = this.headerSearch.register({
      placeholder: 'Search articles by title or date...',
      onChange: (q) => this.search.set(q),
    });
    this.destroyRef.onDestroy(unregister);
  }

  showMore(): void {
    this.visibleLimit.update((n) => n + 60);
  }

  onCardClick(event: MouseEvent, item: ArticleIndexEntry): void {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, app-article-controls')) {
      return;
    }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return;
    }
    void this.router.navigate(['/article', item.id], {
      queryParams: { lang: item.lang },
    });
  }
}

import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { SearchLayoutComponent } from '../../../shared/ui/search-layout.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { BibleSemanticHit } from '../../bible/models/bible.model';
import { BibleService } from '../../bible/services/bible.service';
import { ChannelService } from '../../channels/services/channel.service';
import { Video, formatTimeAgo, formatViewCount } from '../models/video.model';
import { SermonMoment, SermonRagService, rankMomentPromptSources } from '../services/sermon-rag.service';
import { VideoService } from '../services/video.service';
import { VideoLibraryService } from '../services/video-library.service';

type MediaType = 'VIDEO' | 'SHORT' | 'MOMENTS';
type SearchTypeFilter = 'ALL' | 'CHANNELS' | 'BIBLE' | MediaType;
const MEDIA_TYPES: readonly MediaType[] = ['VIDEO', 'SHORT', 'MOMENTS'];
type SearchSort = 'relevance' | 'latest' | 'popular';

@Component({
  selector: 'app-search-page',
  standalone: true,
  imports: [
    SearchLayoutComponent,
    SearchRecentsComponent,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    FormsModule,
    RouterLink,
    InfiniteScrollTriggerDirective,
    BibleVersionPickerComponent,
  ],
  template: `
    <app-search-layout
      class="search-page max-width-box"
      label="Search videos, shorts and moments"
      placeholder="Search media…"
      [value]="draftQuery()"
      [docked]="query().length > 0"
      (valueChange)="draftQuery.set($event)"
      (submitted)="submitSearch()"
      (cleared)="clearSearch()"
    >
      <div search-controls>
        @if (!legacyFilter()) {
          <div class="filter-bar">
            <div class="filter-chips" role="group" aria-label="Search result type">
              @for (f of typeFilters; track f.id) {
                <button type="button" class="pill-chip" [attr.aria-pressed]="isSelected(f.id)"
                  (click)="toggleMediaType(f.id)">{{ f.label }}</button>
              }
            </div>
            @if (filtersVisible() && searchesVideos()) {
              <select class="app-native-select sort-select" aria-label="Sort search results"
                [ngModel]="sort()" (ngModelChange)="selectSort($event)">
                <option value="relevance">Relevance</option>
                <option value="latest">Newest</option>
                <option value="popular">Most viewed</option>
              </select>
            }
          </div>
        }
      </div>

      @if (showsRecents()) {
        <app-search-recents [terms]="recentQueries()" (picked)="submitSearch($event)"
          (removed)="library.removeRecentSearch($event)" />
      } @else if (loading() && resultCount() === 0) {
        <p class="hint" role="status">Searching...</p>
      } @else if (errorMessage() && resultCount() === 0) {
        <ca-error-state title="Could not search" [message]="errorMessage() ?? ''" (retry)="loadMore(true)" />
      } @else if (resultCount() === 0) {
        <ca-empty-state icon="search_off" title="No results for &quot;{{ query() }}&quot;." />
      } @else {
        <div class="section-head result-summary">
          <span role="status">{{ resultCount() }} {{ resultCount() === 1 ? 'result' : 'results' }} loaded</span>
          @if (momentPrompt().length > 0) {
            <button type="button" class="pill-chip active" (click)="askAiMoments()">
              <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
              Ask AI about these moments
            </button>
          }
        </div>
        @if (errorMessage()) {
          <ca-error-state title="Some results could not load" [message]="errorMessage() ?? ''"
            (retry)="loadMore(true)" />
        }
        @if (momentResults().length > 0) {
          <section class="section">
            <h2 class="section-title">Moments ({{ momentResults().length }})</h2>
            <div class="moments-list">
              @for (m of momentResults(); track m.id) {
                <a
                  class="moment-card"
                  [routerLink]="['/watch', m.videoId]"
                  [queryParams]="{ t: m.startSeconds }"
                >
                  <div class="moment-top">
                    <span class="moment-badge" [class.best]="m.tier === 'best'" [class.strong]="m.tier === 'strong'">
                      {{ m.tier === 'best' ? 'Best match' : m.tier === 'strong' ? 'Strong match' : 'Related' }}
                    </span>
                    <span class="moment-time">{{ formatTimestamp(m.startSeconds) }}</span>
                  </div>
                  <h3 class="moment-title">{{ m.title }}</h3>
                  @if (m.speaker) {
                    <div class="moment-speaker">{{ m.speaker }}</div>
                  }
                  @if (m.text) {
                    <p class="moment-text">{{ m.text }}</p>
                  }
                </a>
              }
            </div>
          </section>
        }

        @if (visibleBibleResults().length > 0) {
          <section class="section">
            <div class="section-head">
              <h2 class="section-title">Bible</h2>
              <div class="bible-head-actions">
                <app-bible-version-picker
                  contextKey="bible-search"
                  [maxSelections]="1"
                  [alignRight]="true"
                  (selectionChanged)="onBibleVersionChange($event.primary)"
                />
                @if (typeFilter() === 'ALL' && bibleResults().length > 3) {
                  <a
                    class="see-all-link"
                    [routerLink]="['/bible/search']"
                    [queryParams]="{ q: query().trim(), scope: 'all' }"
                  >
                    See all Bible results
                  </a>
                }
              </div>
            </div>
            <div class="bible-rows">
              @for (b of visibleBibleResults(); track b.id) {
                <a
                  class="bible-row"
                  [routerLink]="['/bible', bibleService.version(), b.bookNumber, b.chapter, b.verse]"
                >
                  <div class="bible-row-head">
                    <span class="bible-ref">{{ b.reference }}</span>
                    @if (b.kind === 'passage') {
                      <span class="bible-kind-pill">Passage</span>
                    }
                  </div>
                  <p class="bible-text">{{ b.text }}</p>
                </a>
              }
            </div>
          </section>
        }

        @if (matchedChannels().length > 0 && typeFilter() === 'CHANNELS') {
          <section class="section">
            <h2 class="section-title">Channels</h2>
            <div class="channel-rows">
              @for (ch of matchedChannels(); track ch.id) {
                <div class="channel-row">
                  <a class="ch-main" [routerLink]="['/channels', ch.id]">
                    @if (ch.avatarUrl) {
                      <img class="ch-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                    } @else {
                      <span class="ch-avatar fallback">
                        {{ ch.title.slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <div class="ch-meta">
                      <span class="ch-name">{{ ch.title }}</span>
                      <span class="ch-sub">{{ ch.videoCount }} videos</span>
                    </div>
                  </a>
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="!isFollowing(ch.id)"
                    (click)="channels.toggleSubscribe(ch.id)"
                  >
                    {{ isFollowing(ch.id) ? 'Following' : 'Follow' }}
                  </button>
                </div>
              }
            </div>
          </section>
        }

        @if (typeFilter() !== 'CHANNELS' && filteredResults().length > 0) {
          <section class="section">
            <div class="results-list">
              @for (v of filteredResults(); track v.id) {
                <a class="result-row" [routerLink]="['/watch', v.id]">
                  <div class="res-thumb-wrap">
                    <img
                      class="res-thumb"
                      [src]="v.thumbnailUrl"
                      [alt]="v.title"
                      loading="lazy"
                    />
                    @if (v.duration && v.duration !== '0:00') {
                      <span class="res-dur">{{ v.duration }}</span>
                    }
                  </div>
                  <div class="res-meta">
                    <h3 class="res-title">{{ v.title }}</h3>
                    <p class="res-stats">
                      @if (v.viewCount > 0) {
                        <span>{{ formatViews(v.viewCount) }}</span>
                      }
                      @if (v.viewCount > 0 && v.publishedAt) {
                        <span> · </span>
                      }
                      @if (v.publishedAt) {
                        <span>{{ formatTime(v.publishedAt) }}</span>
                      }
                    </p>
                    <p class="res-channel">{{ v.channelTitle }}</p>
                    @if (v.description) {
                      <p class="res-desc">{{ v.description }}</p>
                    }
                  </div>
                </a>
              }
            </div>

            @if (hasMore()) {
              <div
                class="load-more-wrap"
                appInfiniteScrollTrigger
                [disabled]="loading()"
                (triggered)="loadMore(false)"
              >
                @if (loading()) {
                  <span class="hint-inline" role="status">Loading more results...</span>
                }
              </div>
            }
          </section>
        }
      }
    </app-search-layout>
  `,
  styleUrls: ['../../../shared/ui/native-select.css'],
  styles: [
    `
      .sort-select {
        max-inline-size: 100%;
        border-radius: var(--radius-pill);
      }
      .search-page {
        padding-top: 16px;
        padding-bottom: 40px;
      }



      .filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .filter-chips {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .filter-chips > .pill-chip,
      .sort-select { min-block-size: var(--search-control-height); }

      .moments-list {
        display: grid;
        gap: 10px;
      }

      .moment-card {
        display: grid;
        gap: 6px;
        min-inline-size: 0;
        padding: 12px 14px;
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        overflow-wrap: anywhere;
      }

      .moment-card:hover { border-color: var(--accent); }
      .moment-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

      .moment-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .moment-badge, .moment-time {
        padding: 3px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        font-size: 12px;
      }

      .moment-badge.best, .moment-badge.strong {
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .moment-title { margin: 0; font-size: 16px; font-weight: 700; }
      .moment-speaker { color: var(--on-surface-muted); font-size: 13px; }
      .moment-text { margin: 0; line-height: 1.45; }

      .result-summary { flex-wrap: wrap; }
      .result-summary button { min-block-size: 44px; white-space: normal; }

      .hint,
      .hint-inline {
        color: var(--on-surface-muted);
        text-align: center;
        padding: 32px 0;
        font-size: 13px;
      }

      .section {
        margin-bottom: 24px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }

      .section-title {
        margin: 0 0 12px;
        font-size: 15px;
        font-weight: 700;
      }

      .section-head .section-title {
        margin-bottom: 0;
      }

      .bible-head-actions {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .see-all-link {
        font-size: 13px;
        font-weight: 600;
        color: var(--accent);
      }

      .bible-rows {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .bible-row {
        display: block;
        padding: 12px 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .bible-row:hover {
        border-color: var(--accent);
      }

      .bible-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }

      .bible-ref {
        font-size: 13px;
        font-weight: 700;
        color: var(--accent);
      }

      .bible-kind-pill {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .bible-text {
        margin: 0;
        font-size: 13px;
        line-height: 1.45;
      }

      .channel-rows {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .channel-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .ch-main {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .ch-avatar {
        width: 48px;
        height: 48px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .ch-avatar.fallback {
        display: grid;
        place-items: center;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .ch-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .ch-name {
        font-weight: 600;
        font-size: 15px;
      }

      .ch-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .results-list {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .result-row {
        display: grid;
        grid-template-columns: 140px 1fr;
        gap: 12px;
        align-items: start;
      }

      @media (min-width: 600px) {
        .result-row {
          grid-template-columns: clamp(200px, 34vw, 300px) 1fr;
          gap: 16px;
        }
      }

      @media (max-width: 599px) {
        .res-title {
          font-size: 14px;
        }

        .res-desc {
          display: none;
        }
      }

      .res-thumb-wrap {
        position: relative;
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .res-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .res-dur {
        position: absolute;
        right: 8px;
        bottom: 8px;
        padding: 2px 6px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: 600;
        background: rgba(0, 0, 0, 0.85);
        color: #ffffff;
      }

      .res-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .res-title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        line-height: 1.35;
      }

      .res-stats,
      .res-channel {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .res-desc {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .load-more-wrap {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 20px;
      }
    `,
  ],
})
export class SearchComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly videoService = inject(VideoService);
  readonly bibleService = inject(BibleService);
  readonly channels = inject(ChannelService);
  private readonly destroyRef = inject(DestroyRef);
  readonly library = inject(VideoLibraryService);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly sermonRag = inject(SermonRagService);
  private readonly aiSearch = inject(AiSearchLauncherService);

  readonly typeFilters: readonly { id: MediaType; label: string }[] = [
    { id: 'VIDEO', label: 'Videos' },
    { id: 'SHORT', label: 'Shorts' },
    { id: 'MOMENTS', label: 'Moments' },
  ];

  readonly query = signal<string>('');
  readonly draftQuery = signal<string>('');
  readonly recentQueries = computed(() => {
    const draft = this.draftQuery().trim().toLowerCase();
    return this.library.recentSearches().filter((term) =>
      !draft || term.toLowerCase().includes(draft),
    ).slice(0, 8);
  });
  readonly typeFilter = signal<SearchTypeFilter>('ALL');
  readonly selectedTypes = signal<readonly MediaType[]>([]);
  readonly legacyFilter = computed(() =>
    this.typeFilter() === 'CHANNELS' || this.typeFilter() === 'BIBLE',
  );
  private readonly selectedOrLegacyTypes = computed(() => {
    const f = this.typeFilter();
    if (f === 'VIDEO' || f === 'SHORT' || f === 'MOMENTS') return [f];
    return this.selectedTypes();
  });
  private readonly effectiveTypes = computed(() => {
    const selected = this.selectedOrLegacyTypes();
    return selected.length ? selected : MEDIA_TYPES;
  });
  readonly searchesVideos = computed(() => !this.legacyFilter() &&
    this.effectiveTypes().some((f) => f !== 'MOMENTS'));
  readonly filtersVisible = signal(false);
  readonly showsRecents = computed(() =>
    !this.query() || (this.draftQuery().trim() !== this.query() && this.recentQueries().length > 0),
  );

  readonly sort = signal<SearchSort>('relevance');
  readonly results = signal<Video[]>([]);
  readonly bibleResults = signal<BibleSemanticHit[]>([]);
  readonly momentResults = signal<SermonMoment[]>([]);
  private readonly loadedMomentQuery = signal<string | null>(null);
  readonly momentPrompt = computed(() =>
    !this.legacyFilter() && this.effectiveTypes().includes('MOMENTS') &&
      this.loadedMomentQuery() === this.query().trim()
      ? rankMomentPromptSources(this.momentResults())
      : [],
  );
  readonly loading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly hasMore = signal<boolean>(true);

  private offset = 0;
  private readonly limit = 24;
  private rawBibleResults: BibleSemanticHit[] = [];
  private requestId = 0;

  readonly matchedChannels = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q || this.typeFilter() !== 'CHANNELS') return [];
    return this.channels
      .rankedChannels()
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.description?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 8);
  });

  readonly filteredResults = computed(() => {
    const f = this.typeFilter();
    if (f === 'CHANNELS' || f === 'BIBLE') return [];
    return this.results();
  });

  readonly visibleBibleResults = computed(() =>
    this.typeFilter() === 'BIBLE' ? this.bibleResults() : [],
  );
  readonly resultCount = computed(() =>
    this.filteredResults().length + this.visibleBibleResults().length +
    this.matchedChannels().length + this.momentResults().length,
  );

  ngOnInit(): void {
    void this.channels.fetchChannels();
    void this.channels.loadSubscriptions();
    if (this.bibleService.books().length === 0) {
      void this.bibleService.loadChapter(
        this.bibleService.bookNumber(),
        this.bibleService.chapter(),
      );
    }
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      const q = (qp.get('q') ?? '').trim();
      const rawType = qp.get('type') as SearchTypeFilter | null;
      const rawSort = qp.get('sort') as SearchSort | null;
      const requested = (qp.get('types') ?? '').split(',');
      const nextSelection = MEDIA_TYPES.filter((type) => requested.includes(type));
      const nextType: SearchTypeFilter =
        rawType && ['ALL', 'VIDEO', 'SHORT', 'CHANNELS', 'BIBLE', 'MOMENTS'].includes(rawType)
          ? rawType
          : 'ALL';
      const nextSort: SearchSort =
        rawSort && ['relevance', 'latest', 'popular'].includes(rawSort)
          ? rawSort
          : 'relevance';

      const changed =
        q !== this.query() ||
        nextType !== this.typeFilter() ||
        nextSelection.join(',') !== this.selectedTypes().join(',') ||
        nextSort !== this.sort();
      if (changed) {
        if (q !== this.query()) {
          this.draftQuery.set(q);
          this.clearResultSets();
        }
        this.query.set(q);
        this.typeFilter.set(nextType);
        this.selectedTypes.set(nextSelection);
        this.sort.set(nextSort);
        void this.loadMore(true);
      }
    });
  }

  ngOnDestroy(): void {
    this.requestId++;
  }

  submitSearch(value = this.draftQuery()): void {
    const q = value.trim();
    if (!q) {
      if (this.query()) this.clearSearch();
      return;
    }
    this.library.addRecentSearch(q);
    this.updateSearch(q);
  }

  clearSearch(): void {
    this.updateSearch('');
  }

  private updateSearch(q: string): void {
    if (q !== this.query()) this.clearResultSets();
    this.query.set(q);
    this.draftQuery.set(q);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: q || null,
        type: this.typeFilter() === 'ALL' ? null : this.typeFilter(),
        types: this.selectedTypes().join(',') || null,
        sort: this.sort() === 'relevance' ? null : this.sort(),
      },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  async onBibleVersionChange(versionId: string): Promise<void> {
    await this.bibleService.loadVersion(
      versionId,
      this.bibleService.bookNumber(),
      this.bibleService.chapter(),
    );
    if (this.rawBibleResults.length > 0) {
      const localized = await this.bibleService.resolveSearchHitsInVersion(
        this.rawBibleResults,
        this.bibleService.version(),
      );
      this.bibleResults.set(localized);
    }
  }

  isSelected(type: MediaType): boolean {
    return this.selectedOrLegacyTypes().includes(type);
  }

  toggleMediaType(type: MediaType): void {
    const current = this.selectedOrLegacyTypes();
    this.selectedTypes.set(MEDIA_TYPES.filter((candidate) =>
      candidate === type ? !current.includes(type) : current.includes(candidate),
    ));
    this.typeFilter.set('ALL');
    if (!this.query()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: null, types: this.selectedTypes().join(',') || null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  selectType(f: SearchTypeFilter): void {
    this.selectedTypes.set([]);
    this.typeFilter.set(f);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: f === 'ALL' ? null : f, types: null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  selectSort(nextSort: SearchSort): void {
    this.sort.set(nextSort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: nextSort === 'relevance' ? null : nextSort },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  private clearResultSets(): void {
    this.results.set([]);
    this.rawBibleResults = [];
    this.bibleResults.set([]);
    this.momentResults.set([]);
  }

  async loadMore(refresh: boolean): Promise<void> {
    const q = this.query().trim();
    if (!q) {
      this.requestId++;
      this.filtersVisible.set(false);
      this.clearResultSets();
      this.loadedMomentQuery.set(null);
      this.errorMessage.set(null);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }
    if (this.typeFilter() === 'CHANNELS') {
      this.requestId++;
      this.momentResults.set([]);
      this.loadedMomentQuery.set(null);
      this.errorMessage.set(null);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }
    if (!refresh && (this.loading() || !this.hasMore())) return;

    const reqId = ++this.requestId;
    if (refresh) {
      this.offset = 0;
      this.clearResultSets();
      this.loadedMomentQuery.set(null);
      this.hasMore.set(true);
      this.errorMessage.set(null);
      this.analytics.trackFeatureAction('video_search', 'search_query', {
        query: q,
        type: this.selectedTypes().join(',') || this.typeFilter(),
        sort: this.sort(),
      });
    }

    this.loading.set(true);
    try {
      const f = this.typeFilter();
      if (f === 'BIBLE') {
        this.hasMore.set(false);
        const res = await this.bibleService.searchSemantic(q, 40).catch(() => ({
          query: q,
          count: 0,
          results: [],
        }));
        if (reqId !== this.requestId) return;
        const filtered = (res.results || []).filter(
          (h) => h.bookNumber != null && h.chapter != null && h.verse != null,
        );
        this.rawBibleResults = filtered;
        const localized = await this.bibleService.resolveSearchHitsInVersion(
          filtered,
          this.bibleService.version(),
        );
        if (reqId === this.requestId) {
          this.bibleResults.set(localized);
        }
        return;
      }

      const requested = this.effectiveTypes();
      const type = requested.includes('SHORT') && requested.includes('VIDEO')
        ? 'ALL' : requested.includes('SHORT') ? 'SHORT' : 'VIDEO';
      const [videos, moments] = await Promise.allSettled([
        this.searchesVideos() ? this.videoService.searchVideos(q, {
          type, sort: this.sort(), limit: this.limit, offset: this.offset,
        }) : Promise.resolve([] as Video[]),
        refresh && requested.includes('MOMENTS') ? this.sermonRag.searchMoments(q, 30) : Promise.resolve(null),
      ]);
      if (reqId !== this.requestId) return;

      if (videos.status === 'fulfilled') {
        const batch = videos.value;
        const seen = new Set(this.results().map((v) => v.id));
        this.results.update((current) => [...current, ...batch.filter((v) => !seen.has(v.id))]);
        this.offset += batch.length;
        this.hasMore.set(this.searchesVideos() && batch.length >= this.limit);
      } else {
        this.hasMore.set(false);
      }

      if (moments.status === 'fulfilled' && moments.value) {
        this.momentResults.set(moments.value);
        this.loadedMomentQuery.set(q);
      }
      if (videos.status === 'rejected' || moments.status === 'rejected') {
        this.errorMessage.set('Search failed. Please check your connection and try again.');
      }
    } catch {
      if (reqId === this.requestId) {
        this.errorMessage.set('Search failed. Please check your connection and try again.');
        this.hasMore.set(false);
      }
    } finally {
      if (reqId === this.requestId) {
        this.filtersVisible.set(true);
        this.loading.set(false);
      }
    }
  }

  isFollowing(id: string): boolean {
    return this.channels.subscribedIds().includes(id);
  }

  formatViews(n: number): string {
    return formatViewCount(n);
  }

  formatTime(iso: string): string {
    return formatTimeAgo(iso);
  }

  formatTimestamp(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  askAiMoments(): void {
    const q = this.query().trim();
    const moments = this.momentPrompt();
    if (!q || moments.length === 0) return;
    this.aiSearch.launchMomentsSummary({
      userQuery: q,
      moments: moments.map((m) => ({
        videoId: m.videoId,
        startSeconds: m.startSeconds,
      })),
    });
  }
}

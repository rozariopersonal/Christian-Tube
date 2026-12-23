import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { ChannelService } from '../../channels/services/channel.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';

export type SubscriptionsWatchFilter = 'all' | 'unwatched' | 'in_progress' | 'watched';

@Component({
  selector: 'app-subscriptions-page',
  standalone: true,
  imports: [
    RouterLink,
    VideoCardComponent,
    InfiniteScrollTriggerDirective,
    CaEmptyStateComponent,
    CaErrorStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="subs-page max-width-box">
      <header class="page-head">
        <div>
          <h1 class="font-display">Following</h1>
          <p class="sub">Latest uploads from channels you follow</p>
        </div>
        <div class="head-actions">
          <button
            type="button"
            class="icon-btn refresh-btn"
            aria-label="Refresh following feed"
            title="Refresh"
            [disabled]="loading()"
            (click)="refreshFollowing()"
          >
            <span class="material-symbols-rounded" [class.spinning]="loading()" aria-hidden="true">refresh</span>
          </button>
          <a class="pill-chip active" routerLink="/channels">
            <span class="material-symbols-rounded btn-icon" aria-hidden="true">tune</span>
            Manage
          </a>
        </div>
      </header>

      @if (channels.subscribedIds().length > 0) {
        <div class="controls-row">
          <div class="search-wrap">
            <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
            <input
              type="search"
              class="search-input"
              placeholder="Filter followed videos..."
              aria-label="Search followed videos"
              [value]="searchQuery()"
              (input)="onSearchInput($event)"
            />
            @if (searchQuery()) {
              <button
                type="button"
                class="clear-search-btn"
                aria-label="Clear search"
                (click)="searchQuery.set('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>

          <div class="status-strip" role="group" aria-label="Filter by watch status">
            <button
              type="button"
              class="pill-chip"
              [class.active]="watchFilter() === 'all'"
              [attr.aria-pressed]="watchFilter() === 'all'"
              (click)="watchFilter.set('all')"
            >
              All
            </button>
            <button
              type="button"
              class="pill-chip"
              [class.active]="watchFilter() === 'unwatched'"
              [attr.aria-pressed]="watchFilter() === 'unwatched'"
              (click)="toggleWatchFilter('unwatched')"
            >
              Unwatched
            </button>
            <button
              type="button"
              class="pill-chip"
              [class.active]="watchFilter() === 'in_progress'"
              [attr.aria-pressed]="watchFilter() === 'in_progress'"
              (click)="toggleWatchFilter('in_progress')"
            >
              In Progress
            </button>
            <button
              type="button"
              class="pill-chip"
              [class.active]="watchFilter() === 'watched'"
              [attr.aria-pressed]="watchFilter() === 'watched'"
              (click)="toggleWatchFilter('watched')"
            >
              Watched
            </button>
          </div>
        </div>
      }

      @if (channels.subscribedChannels().length > 0) {
        <div class="channel-strip" role="group" aria-label="Filter by followed channel">
          <button
            type="button"
            class="pill-chip"
            [class.active]="selectedChannelId() === null"
            [attr.aria-pressed]="selectedChannelId() === null"
            (click)="selectChannel(null)"
          >
            All Following
          </button>
          @for (ch of channels.subscribedChannels(); track ch.id) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="selectedChannelId() === ch.id"
              [attr.aria-pressed]="selectedChannelId() === ch.id"
              (click)="selectChannel(ch.id)"
            >
              @if (ch.avatarUrl) {
                <img class="chip-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
              } @else {
                <span class="chip-avatar fallback" aria-hidden="true">
                  {{ ch.title.slice(0, 1).toUpperCase() }}
                </span>
              }
              {{ ch.title }}
            </button>
          }
        </div>
      }

      @if (channels.subscribedIds().length === 0 && !loading()) {
        <ca-empty-state
          icon="subscriptions"
          title="Not following any channels yet"
          description="Follow Christian channels to see their latest sermons and worship here."
          actionLabel="Browse Channels"
          (actionClick)="browseChannels()"
        />
      } @else if (loading() && items().length === 0) {
        <span class="sr-only" role="status">Loading followed channels...</span>
        <div class="video-grid" aria-busy="true" aria-hidden="true">
          @for (i of [1, 2, 3, 4, 5, 6]; track i) {
            <div class="skeleton-card">
              <div class="skeleton-thumb"></div>
              <div class="skeleton-line"></div>
              <div class="skeleton-line short"></div>
            </div>
          }
        </div>
      } @else if (error() && items().length === 0) {
        <ca-error-state
          title="Could not load followed videos"
          [message]="error() ?? ''"
          (retry)="loadMore(true)"
        />
      } @else if (displayItems().length === 0) {
        <ca-empty-state
          [icon]="hasActiveFilters() ? 'filter_list_off' : 'video_library'"
          [title]="emptyStateTitle()"
          [description]="emptyStateDescription()"
          [actionLabel]="hasActiveFilters() ? 'Clear filters' : undefined"
          (actionClick)="clearFilters()"
        />
      } @else {
        <div class="video-grid">
          @for (v of displayItems(); track v.id) {
            <app-video-card [video]="v" />
          }
        </div>

        @if (error()) {
          <div class="load-error-wrap">
            <ca-error-state
              variant="inline"
              title="Could not load more videos"
              [message]="error() ?? ''"
              (retry)="loadMore()"
            />
          </div>
        }

        @if (hasMore()) {
          <div
            class="load-more-wrap"
            appInfiniteScrollTrigger
            [disabled]="loading() || !!error()"
            (triggered)="loadMore()"
          >
            @if (loading()) {
              <span class="loading-more" role="status">Loading more videos...</span>
            }
          </div>
        } @else if (!hasActiveFilters() && !loading()) {
          <div class="caught-up-card" role="status">
            <span class="material-symbols-rounded caught-up-icon" aria-hidden="true">check_circle</span>
            <h2 class="caught-up-title font-display">You're all caught up!</h2>
            <p class="caught-up-sub">You've seen the latest uploads from channels you follow.</p>
            <a class="discover-link" routerLink="/channels">
              Discover More Channels
            </a>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .subs-page {
        padding-top: 16px;
        padding-bottom: 40px;
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;
      }

      .page-head h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .head-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }

      .refresh-btn {
        width: 36px;
        height: 36px;
      }

      .refresh-btn .material-symbols-rounded.spinning {
        animation: subsSpin 750ms linear infinite;
      }

      @keyframes subsSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .sub {
        margin: 2px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .btn-icon {
        font-size: 18px;
      }

      .controls-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
        margin-bottom: 12px;
      }

      .search-wrap {
        position: relative;
        display: flex;
        align-items: center;
        flex: 1 1 220px;
        min-width: 0;
        max-width: 100%;
      }

      @media (min-width: 600px) {
        .search-wrap {
          max-width: 380px;
        }
      }

      .search-icon {
        position: absolute;
        left: 12px;
        font-size: 18px;
        color: var(--on-surface-muted);
        pointer-events: none;
      }

      .search-input {
        width: 100%;
        height: 38px;
        padding: 0 36px 0 38px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: 14px;
        outline: none;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .search-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-color: var(--accent);
        background-color: var(--surface);
      }

      .refresh-btn:focus-visible,
      .clear-search-btn:focus-visible,
      .discover-link:focus-visible,
      .head-actions .pill-chip:focus-visible,
      .status-strip .pill-chip:focus-visible,
      .channel-strip .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .clear-search-btn {
        position: absolute;
        right: 6px;
        width: 26px;
        height: 26px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .clear-search-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .clear-search-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .status-strip {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        max-width: 100%;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .status-strip::-webkit-scrollbar {
        display: none;
      }

      .channel-strip {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        max-width: 100%;
        padding-bottom: 16px;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .channel-strip::-webkit-scrollbar {
        display: none;
      }

      .chip-avatar {
        width: 18px;
        height: 18px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .chip-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 10px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .video-grid {
        display: grid;
        gap: 24px 16px;
        grid-template-columns: 1fr;
      }

      @media (min-width: 600px) {
        .video-grid {
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        }
      }

      .load-more-wrap {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 24px;
      }

      .loading-more {
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .load-error-wrap {
        margin-top: 16px;
      }

      .caught-up-card {
        margin-top: 32px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 32px 24px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        text-align: center;
      }

      .caught-up-icon {
        font-size: 36px;
        color: var(--accent-text);
      }

      .caught-up-title {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
      }

      .caught-up-sub {
        margin: 0;
        font-size: 14px;
        color: var(--on-surface-muted);
      }

      .discover-link {
        margin-top: 8px;
        display: inline-flex;
        align-items: center;
        padding: 10px 18px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 14px;
        font-weight: 600;
      }

      .skeleton-card {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .skeleton-thumb {
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
      }

      .skeleton-line {
        height: 14px;
        border-radius: var(--radius-xs);
        background-color: var(--surface-variant);
      }

      .skeleton-line.short {
        width: 60%;
      }
    `,
  ],
})
export class SubscriptionsComponent implements OnInit {
  readonly channels = inject(ChannelService);
  private readonly library = inject(VideoLibraryService);
  private readonly videoService = inject(VideoService);
  private readonly router = inject(Router);

  readonly selectedChannelId = signal<string | null>(null);
  readonly searchQuery = signal<string>('');
  readonly watchFilter = signal<SubscriptionsWatchFilter>('all');
  readonly items = signal<Video[]>([]);
  readonly loading = signal<boolean>(false);
  readonly hasMore = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly hasActiveFilters = computed(
    () =>
      this.selectedChannelId() !== null ||
      this.watchFilter() !== 'all' ||
      this.searchQuery().trim().length > 0,
  );

  readonly displayItems = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const status = this.watchFilter();
    let list = this.items();

    if (query) {
      list = list.filter(
        (v) =>
          v.title.toLowerCase().includes(query) ||
          v.channelTitle.toLowerCase().includes(query),
      );
    }

    switch (status) {
      case 'watched':
        return list.filter((v) => this.library.isWatched(v.id));
      case 'unwatched':
        return list.filter((v) => !this.library.isWatched(v.id));
      case 'in_progress':
        return list.filter((v) => this.library.isInProgress(v.id));
      default:
        return list;
    }
  });

  readonly emptyStateTitle = computed(() => {
    if (this.searchQuery().trim()) {
      return `No videos match "${this.searchQuery().trim()}"`;
    }
    if (this.watchFilter() !== 'all') {
      return 'No videos match the selected filter.';
    }
    return 'No videos found for the selected channel.';
  });

  readonly emptyStateDescription = computed(() =>
    this.hasActiveFilters()
      ? 'Try clearing your search or changing the active filter.'
      : undefined,
  );

  private offset = 0;
  private loadGen = 0;
  private readonly limit = 24;
  private lastSyncedSubKey = [...this.channels.subscribedIds()].sort().join(',');

  constructor() {
    effect(() => {
      const subKey = [...this.channels.subscribedIds()].sort().join(',');
      if (subKey !== this.lastSyncedSubKey) {
        this.lastSyncedSubKey = subKey;
        untracked(() => {
          void this.loadMore(true);
        });
      }
    });
  }

  ngOnInit(): void {
    void this.channels.loadSubscriptions();
    void this.channels.fetchChannels();
    void this.loadMore(true);
  }

  onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
  }

  toggleWatchFilter(mode: Exclude<SubscriptionsWatchFilter, 'all'>): void {
    this.watchFilter.set(this.watchFilter() === mode ? 'all' : mode);
  }

  clearFilters(): void {
    const channelChanged = this.selectedChannelId() !== null;
    this.searchQuery.set('');
    this.watchFilter.set('all');
    if (channelChanged) {
      this.selectChannel(null);
    }
  }

  browseChannels(): void {
    void this.router.navigate(['/channels']);
  }

  selectChannel(channelId: string | null): void {
    this.selectedChannelId.set(channelId);
    void this.loadMore(true);
  }

  async refreshFollowing(): Promise<void> {
    await this.channels.loadSubscriptions(true);
    await this.loadMore(true);
  }

  async loadMore(refresh = false): Promise<void> {
    if (this.loading() && !refresh) return;
    const subIds = this.channels.subscribedIds();
    if (subIds.length === 0) {
      this.loadGen++;
      this.items.set([]);
      this.hasMore.set(false);
      this.error.set(null);
      this.loading.set(false);
      return;
    }

    if (refresh) {
      this.offset = 0;
      this.hasMore.set(true);
    }
    if (!this.hasMore()) return;

    const reqGen = ++this.loadGen;
    this.loading.set(true);
    this.error.set(null);
    try {
      const chId = this.selectedChannelId();
      const batch = await this.videoService.queryVideos({
        channelId: chId ?? undefined,
        channelIds: chId ? undefined : subIds,
        type: 'VIDEO',
        limit: this.limit,
        offset: this.offset,
      });
      if (reqGen !== this.loadGen) return;
      if (refresh) {
        this.items.set(batch);
      } else {
        const seen = new Set(this.items().map((v) => v.id));
        this.items.set([
          ...this.items(),
          ...batch.filter((v) => !seen.has(v.id)),
        ]);
      }
      this.offset += batch.length;
      this.hasMore.set(batch.length >= this.limit);
    } catch (err) {
      if (reqGen !== this.loadGen) return;
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load videos',
      );
    } finally {
      if (reqGen === this.loadGen) {
        this.loading.set(false);
      }
    }
  }
}

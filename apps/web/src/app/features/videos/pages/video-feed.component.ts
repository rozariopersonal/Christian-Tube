import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppConfig } from '../../../core/config/app-config';
import { AccountAvatarMenuComponent } from '../../../core/auth/account-avatar-menu.component';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import {
  ContentFilterSelection,
  ContentFilterSheetComponent,
  ContentFilterWatchStatus,
} from '../../../shared/ui/content-filter-sheet.component';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { VideoWatchedOverlaysComponent } from '../../../shared/ui/video-watched-overlays.component';
import { ChannelService } from '../../channels/services/channel.service';
import { CuratedVideosService } from '../../curated/services/curated-videos.service';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { normalizeVideo } from '../models/video.model';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { DiscoverFeatureCardComponent } from '../../discovery/components/discover-feature-card.component';

@Component({
  selector: 'app-video-feed',
  standalone: true,
  imports: [
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaSkeletonComponent,
    RouterLink,
    VideoCardComponent,
    InfiniteScrollTriggerDirective,
    VideoWatchedOverlaysComponent,
    AccountAvatarMenuComponent,
    GroupAvatarComponent,
    DiscoverFeatureCardComponent,
    ContentFilterSheetComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="feed-page">
      <header class="feed-header">
        @if (screen.isCompact()) {
          <div class="compact-bar max-width-box">
            <div class="brand">
              <img src="logo.png" alt="ChristianApp" width="28" height="28" />
              <span class="brand-title font-display">{{ appName }}</span>
            </div>
            <div class="actions">
              <a class="icon-btn" routerLink="/search" aria-label="Search" title="Search">
                <span class="material-symbols-rounded">search</span>
              </a>
              <a class="icon-btn" routerLink="/channels" aria-label="Channels" title="Channels">
                <span class="material-symbols-rounded">subscriptions</span>
              </a>
              <a class="icon-btn notif-btn" routerLink="/notifications" aria-label="Notifications" title="Notifications">
                <span class="material-symbols-rounded" aria-hidden="true">notifications</span>
                @if (notifications.unreadCount() > 0) {
                  <span class="notif-badge" aria-hidden="true">
                    {{ notifications.unreadCount() > 99 ? '99+' : notifications.unreadCount() }}
                  </span>
                }
              </a>
              <app-account-avatar-menu />
            </div>
          </div>
        }

        <div class="filter-bar max-width-box">
          <button
            type="button"
            class="filters-trigger"
            [class.active]="activeFilterCount() > 0"
            aria-label="Open filters"
            (click)="openFilters()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">tune</span>
            <span class="filters-label">Filters</span>
            @if (activeFilterCount() > 0) {
              <span class="filters-badge">{{ activeFilterCount() }}</span>
            }
          </button>

          <div class="filter-strip" role="group" aria-label="Feed filters">
            <button
              type="button"
              class="pill-chip"
              [class.active]="!hasActiveFilters()"
              [attr.aria-pressed]="!hasActiveFilters()"
              (click)="selectAll()"
            >
              All
            </button>

            <button
              type="button"
              class="pill-chip chip-favourite"
              [class.active]="favouriteOnly()"
              [attr.aria-pressed]="favouriteOnly()"
              (click)="selectFavourite()"
            >
              <span class="material-symbols-rounded" [class.filled]="favouriteOnly()" aria-hidden="true">favorite</span> Favourites
            </button>

            <button
              type="button"
              class="pill-chip chip-watch-later"
              [class.active]="watchLaterOnly()"
              [attr.aria-pressed]="watchLaterOnly()"
              (click)="selectWatchLater()"
            >
              <span class="material-symbols-rounded" [class.filled]="watchLaterOnly()" aria-hidden="true">watch_later</span> Watch Later
            </button>

            <button
              type="button"
              class="pill-chip"
              [class.active]="watchStatus() === 'in_progress'"
              [attr.aria-pressed]="watchStatus() === 'in_progress'"
              (click)="selectStatus('in_progress')"
            >
              In Progress
            </button>

            @for (g of curated.publicGroups(); track g.id) {
              @if (g.videoCount > 0) {
                <button
                  type="button"
                  class="pill-chip"
                  [class.active]="selectedGroupIds().includes(g.id)"
                  [attr.aria-pressed]="selectedGroupIds().includes(g.id)"
                  (click)="selectGroup(g.id)"
                >
                  <app-group-avatar [iconName]="g.iconName" [iconColor]="g.iconColor" [size]="16" />
                  {{ g.name }}
                </button>
              }
            }

            @for (ch of topChannels(); track ch.id) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedChannelIds().includes(ch.id)"
                [attr.aria-pressed]="selectedChannelIds().includes(ch.id)"
                (click)="selectChannel(ch.id)"
              >
                @if (ch.avatarUrl) {
                  <img class="chip-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                } @else {
                  <span class="chip-avatar fallback">
                    {{ ch.title.slice(0, 1).toUpperCase() }}
                  </span>
                }
                {{ ch.title }}
              </button>
            }

            <a class="pill-chip" routerLink="/channels">+ Explore Channels</a>
          </div>

          <button
            type="button"
            class="icon-btn refresh-btn"
            aria-label="Refresh feed"
            title="Refresh"
            [disabled]="videos.isLoading()"
            (click)="reload()"
          >
            <span class="material-symbols-rounded" [class.spinning]="videos.isLoading()" aria-hidden="true">refresh</span>
          </button>
        </div>
      </header>

      <div class="feed-body max-width-box">
        <ca-discover-feature-card surface="feed" />
        @if (videos.error()) {
          <ca-error-state title="Could not load videos" [message]="videos.error() ?? ''" (retry)="reload()" />
        } @else if (displayVideos().length === 0 && ((videos.isLoading() && !isLocalOnlyFilter()) || videos.inProgressLoading() && watchStatus() === 'in_progress')) {
          <span class="sr-only" role="status">Loading videos</span>
          <div class="video-grid" aria-busy="true" aria-hidden="true">
            @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) {
              <ca-skeleton preset="videoCard" />
            }
          </div>
        } @else if (displayVideos().length === 0 && !hasActiveFilters() && channels.subscribedIds().length === 0) {
          <div class="empty-filter-wrap empty-feed-wrap">
            <ca-empty-state
              icon="subscriptions"
              title="Your Feed is Empty"
              description="Follow channels to see their latest videos and shorts here."
            />
            <a class="discover-link" routerLink="/channels">
              Explore Channels
            </a>
          </div>
        } @else if (displayVideos().length === 0) {
          <div class="empty-filter-wrap">
            <ca-empty-state
              [icon]="emptyStateIcon()"
              [title]="emptyStateTitle()"
              actionLabel="Show All Videos"
              (actionClick)="selectAll()"
            />
            @if (videos.hasMore() && !isLocalOnlyFilter()) {
              <button
                type="button"
                class="load-more-btn"
                [disabled]="videos.isLoading()"
                (click)="loadMore()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">expand_more</span>
                Load more videos
              </button>
            }
          </div>
        } @else {
          <div class="video-grid">
            @for (video of topBatch(); track video.id) {
              <app-video-card [video]="video" />
            }
          </div>

          @if (!hasActiveFilters() && videos.shorts().length === 0 &&
              videos.shortsHasMore() && !videos.shortsLoading() && !videos.shortsError()) {
            <div appInfiniteScrollTrigger (triggered)="videos.fetchShorts()" aria-hidden="true"></div>
          }
          @if (shelfShorts().length > 0 && !hasActiveFilters()) {
            <section class="shorts-shelf">
              <div class="shelf-head">
                <div class="shelf-title">
                  <span class="material-symbols-rounded shelf-icon">smart_display</span>
                  <h2 class="font-display">Shorts</h2>
                </div>
                <a class="shelf-more" routerLink="/shorts">View all</a>
              </div>
              <div class="shelf-strip" (scroll)="onShortsScroll($event)">
                @for (short of shelfShorts(); track short.id) {
                  <a
                    class="shelf-card"
                    routerLink="/shorts"
                    [queryParams]="{ shortId: short.id }"
                  >
                    <div class="shelf-thumb-wrap">
                      <img
                        class="shelf-thumb"
                        [src]="short.thumbnailUrl"
                        [alt]="short.title"
                        loading="lazy"
                      />
                      <app-video-watched-overlays [videoId]="short.id" />
                    </div>
                    <h3 class="shelf-card-title">{{ short.title }}</h3>
                    <span class="shelf-card-sub">{{ short.channelTitle }}</span>
                  </a>
                }
                @if (videos.shortsLoading()) {
                  <span class="shelf-loading" role="status">Loading more shorts...</span>
                }
              </div>
            </section>
          }

          @if (restBatch().length > 0) {
            <div class="video-grid rest-grid">
              @for (video of restBatch(); track video.id) {
                <app-video-card [video]="video" />
              }
            </div>
          }

          @if (videos.hasMore() && !isLocalOnlyFilter()) {
            <div
              class="load-more-wrap"
              appInfiniteScrollTrigger
              [disabled]="videos.isLoading()"
              (triggered)="videos.fetchVideos()"
            >
              @if (videos.isLoading()) {
                <span class="loading-more" role="status">Loading more videos...</span>
              }
            </div>
          } @else if (!hasActiveFilters() && !videos.hasMore() && !videos.isLoading()) {
            <div class="caught-up-card" role="status">
              <span class="material-symbols-rounded caught-up-icon" aria-hidden="true">check_circle</span>
              <h2 class="caught-up-title font-display">You're all caught up!</h2>
              <p class="caught-up-sub">You've reached the end of your video feed.</p>
              <a class="discover-link" routerLink="/channels">
                Discover More Channels
              </a>
            </div>
          }
        }
      </div>

      <app-content-filter-sheet
        [open]="filtersOpen()"
        [watchStatus]="watchStatus()"
        [selectedChannelIds]="selectedChannelIds()"
        [selectedGroupIds]="selectedGroupIds()"
        [groups]="curated.publicGroups()"
        (applied)="applyModalFilters($event)"
        (closed)="filtersOpen.set(false)"
      />
    </div>
  `,
  styles: [
    `
      .feed-header {
        position: sticky;
        top: var(--shell-top-offset);
        z-index: var(--z-sticky);
        background-color: var(--bg);
        border-bottom: 1px solid var(--surface-border);
      }

      .compact-bar {
        height: var(--topbar-height);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 1;
        min-width: 0;
      }

      .brand-title {
        font-size: clamp(17px, 4.5vw, 20px);
        font-weight: 700;
        letter-spacing: -0.4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .actions {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .notif-btn {
        position: relative;
      }

      .notif-badge {
        position: absolute;
        inset-block-start: 4px;
        inset-inline-end: 4px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: 10px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
        pointer-events: none;
      }

      .filter-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-top: 8px;
        padding-bottom: 10px;
        min-width: 0;
      }

      .filters-trigger {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-body-sm, 13px);
        font-weight: 600;
        line-height: 1.25;
        white-space: nowrap;
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .filters-trigger:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong, var(--surface-border));
        }
      }

      .filters-trigger.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .filters-trigger:focus-visible,
      .refresh-btn:focus-visible,
      .icon-btn:focus-visible,
      .pill-chip:focus-visible,
      .load-more-btn:focus-visible,
      .discover-link:focus-visible,
      .shelf-more:focus-visible,
      .shelf-card:focus-visible {
        outline: var(--border-focus, 2px) solid var(--accent);
        outline-offset: 2px;
      }

      .filters-trigger .material-symbols-rounded {
        font-size: 18px;
      }

      .filters-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-label-sm, 11px);
        font-weight: 700;
        line-height: 1;
      }

      .filter-strip {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 3px 2px;
        overflow-x: auto;
        scroll-padding-inline: 8px;
        scrollbar-width: none;
      }

      .filter-strip::-webkit-scrollbar {
        display: none;
      }

      .filter-strip .pill-chip {
        flex: 0 0 auto;
        height: var(--control-sm, 32px);
        padding-inline: var(--space-3, 12px);
        font-size: var(--text-body-sm, 13px);
        font-weight: 500;
        line-height: 1.25;
      }

      @media (hover: hover) {
        .filter-strip .pill-chip:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong, var(--surface-border));
        }
      }

      .filter-strip .pill-chip.active,
      .filter-strip .pill-chip[aria-pressed='true'] {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
        font-weight: 600;
      }

      .filter-strip .pill-chip.chip-favourite.active,
      .filter-strip .pill-chip.chip-favourite[aria-pressed='true'] {
        background-color: var(--favourite-soft, color-mix(in srgb, var(--favourite) 14%, transparent));
        border-color: var(--favourite);
        color: var(--favourite);
      }

      .filter-strip .pill-chip.chip-watch-later.active,
      .filter-strip .pill-chip.chip-watch-later[aria-pressed='true'] {
        background-color: var(--watch-later-soft, color-mix(in srgb, var(--watch-later) 14%, transparent));
        border-color: var(--watch-later);
        color: var(--watch-later);
      }

      .filter-strip .pill-chip .material-symbols-rounded {
        font-size: 16px;
      }

      .refresh-btn {
        flex-shrink: 0;
        width: 36px;
        height: 36px;
      }

      .refresh-btn .material-symbols-rounded.spinning {
        animation: feedSpin 750ms linear infinite;
      }

      @keyframes feedSpin {
        to {
          transform: rotate(360deg);
        }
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

      .feed-body {
        padding-top: 16px;
        padding-bottom: 40px;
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

      .rest-grid {
        margin-top: 24px;
      }

      .shorts-shelf {
        margin-top: 28px;
        padding: 18px 0;
        border-top: 1px solid var(--surface-border);
        border-bottom: 1px solid var(--surface-border);
      }

      .shelf-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 14px;
      }

      .shelf-title {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .shelf-title h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
      }

      .shelf-icon {
        color: var(--accent-text);
      }

      .shelf-more {
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
      }

      .shelf-strip {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(150px, 180px);
        gap: 12px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        -ms-overflow-style: none;
        padding-bottom: 4px;
      }

      .shelf-strip::-webkit-scrollbar {
        display: none;
      }

      .shelf-loading {
        align-self: center;
        min-width: 160px;
        padding: 10px 0;
        text-align: center;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .shelf-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .shelf-thumb-wrap {
        position: relative;
        aspect-ratio: 9 / 16;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .shelf-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .shelf-card-title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .shelf-card-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .empty-filter-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .load-more-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 10px 18px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface);
        font-size: 14px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .load-more-btn:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .load-more-btn .material-symbols-rounded {
        font-size: 18px;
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

      .empty-feed-wrap .discover-link {
        margin-top: 0;
      }
    `,
  ],
})
export class VideoFeedComponent implements OnInit {
  readonly videos = inject(VideoService);
  readonly library = inject(VideoLibraryService);
  readonly channels = inject(ChannelService);
  readonly screen = inject(ScreenClassService);
  readonly curated = inject(CuratedVideosService);
  readonly userSync = inject(UserSyncService);
  readonly notifications = inject(NotificationsService);
  private readonly analytics = inject(WebAnalyticsService);

  readonly appName = AppConfig.appName;
  readonly filtersOpen = signal(false);

  readonly watchStatus = signal<ContentFilterWatchStatus>('all');
  readonly selectedChannelIds = signal<string[]>([]);
  readonly selectedGroupIds = signal<string[]>([]);
  readonly favouriteOnly = signal<boolean>(false);
  readonly watchLaterOnly = signal<boolean>(false);

  readonly activeFilterCount = computed(
    () =>
      (this.watchStatus() !== 'all' ? 1 : 0) +
      this.selectedChannelIds().length +
      this.selectedGroupIds().length,
  );

  readonly hasActiveFilters = computed(
    () =>
      this.watchStatus() !== 'all' ||
      this.selectedChannelIds().length > 0 ||
      this.selectedGroupIds().length > 0 ||
      this.favouriteOnly() ||
      this.watchLaterOnly(),
  );

  readonly isLocalOnlyFilter = computed(
    () => this.favouriteOnly() || this.watchLaterOnly() ||
      (this.watchStatus() === 'in_progress' && !this.videos.inProgressLookupFailed()),
  );

  readonly emptyStateIcon = computed(() => {
    if (this.favouriteOnly() && this.watchLaterOnly()) return 'bookmark';
    if (this.favouriteOnly()) return 'favorite';
    if (this.watchLaterOnly()) return 'watch_later';
    return 'video_library';
  });

  readonly emptyStateTitle = computed(() => {
    if (this.favouriteOnly() && this.watchLaterOnly()) {
      return 'No matching videos in Favourite & Watch Later.';
    }
    if (this.favouriteOnly()) return 'No favourite videos yet.';
    if (this.watchLaterOnly()) return 'No videos in Watch Later yet.';
    return 'No videos found for this category.';
  });

  readonly displayVideos = computed(() => {
    this.userSync.remoteState();
    this.userSync.pendingOps();
    const feedList = this.videos.videos();

    let source = this.watchStatus() === 'in_progress' && !this.videos.inProgressLookupFailed()
      ? this.videos.inProgressVideos() : feedList;
    if (this.favouriteOnly()) {
      const byId = new Map<string, ReturnType<typeof normalizeVideo>>();
      for (const item of this.userSync.favouriteItems('favourite_video')) {
        const video = normalizeVideo(item);
        if (video.id && video.title) byId.set(video.id, video);
      }
      const ids = this.userSync.favouriteIds('favourite_video');
      const tombstones = this.userSync.remoteState()?.favouriteVideoTombstones ?? {};
      const pendingOps = this.userSync.pendingOps();
      for (const video of feedList) {
        const pendingOp = pendingOps[`favourite_video:${video.id}`];
        const pendingDeleted = pendingOp?.kind === 'watch_item' && pendingOp.isDeleted === true;
        const tombstoned = Boolean(tombstones[video.id]);
        if (ids.has(video.id) || (!tombstoned && !pendingDeleted && this.library.isFavourite(video.id))) {
          byId.set(video.id, video);
        }
      }
      source = [...byId.values()];
      if (this.watchLaterOnly()) {
        const wlIds = this.library.watchLaterIds();
        source = source.filter((v) => wlIds.has(v.id));
      }
    } else if (this.watchLaterOnly()) {
      source = this.library.watchLater();
    }

    if (this.isLocalOnlyFilter() && this.selectedChannelIds().length > 0) {
      const channelSet = new Set(this.selectedChannelIds());
      const groupSet = new Set(this.selectedGroupIds());
      source = source.filter((v) => channelSet.has(v.channelId) ||
        (this.watchStatus() === 'in_progress' && !!v.groupId && groupSet.has(v.groupId)));
    } else if (this.watchStatus() === 'in_progress' && !this.favouriteOnly() &&
        !this.watchLaterOnly() && this.selectedGroupIds().length > 0) {
      const groupSet = new Set(this.selectedGroupIds());
      source = source.filter((v) => !!v.groupId && groupSet.has(v.groupId));
    }

    switch (this.watchStatus()) {
      case 'watched':
        return source.filter((v) => this.library.isWatched(v.id));
      case 'unwatched':
        return source.filter((v) => !this.library.isWatched(v.id));
      case 'in_progress':
        return source.filter((v) => this.library.isInProgress(v.id));
      default:
        return source;
    }
  });

  readonly topChannels = computed(() => {
    const subs = this.channels.subscribedChannels();
    if (subs.length <= 3) return subs;
    const freq = new Map<string, number>();
    for (const v of this.videos.videos()) {
      if (v.channelId) {
        freq.set(v.channelId, (freq.get(v.channelId) ?? 0) + 1);
      }
    }
    return [...subs]
      .sort((a, b) => {
        const diff = (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0);
        if (diff !== 0) return diff;
        return (b.videoCount ?? 0) - (a.videoCount ?? 0);
      })
      .slice(0, 3);
  });

  readonly topBatch = computed(() => this.displayVideos().slice(0, 6));
  readonly restBatch = computed(() => this.displayVideos().slice(6));
  readonly shelfShorts = computed(() => this.videos.shorts());

  private lastSyncedSubKey = [...this.channels.subscribedIds()].sort().join(',');

  constructor() {
    effect(() => {
      if (this.watchStatus() !== 'in_progress' || this.favouriteOnly() || this.watchLaterOnly()) return;
      const ids = this.library.inProgressVideoIds();
      untracked(() => { void this.videos.loadInProgressVideos(ids); });
    });
    effect(() => {
      const subs = this.channels.subscribedIds();
      const subKey = [...subs].sort().join(',');
      if (subKey !== this.lastSyncedSubKey) {
        this.lastSyncedSubKey = subKey;
        untracked(() => {
          if (this.videos.shorts().length || this.videos.shortsLoading()) {
            void this.videos.fetchShorts(true);
          }
          const currentChannels = this.selectedChannelIds();
          const pruned = currentChannels.filter((id) => subs.includes(id));
          if (pruned.length !== currentChannels.length) {
            this.selectedChannelIds.set(pruned);
            this.applyFilter();
          } else if (
            currentChannels.length === 0 &&
            this.selectedGroupIds().length === 0
          ) {
            this.applyFilter();
          }
        });
      }
    });
  }

  ngOnInit(): void {
    void this.channels.loadSubscriptions();
    void this.channels.fetchChannels();
    void this.curated.fetchPublicGroups();
    this.applyFilter();
    this.videos.ensureVideosFresh();
  }

  openFilters(): void {
    this.filtersOpen.set(true);
  }

  applyModalFilters(selection: ContentFilterSelection): void {
    this.watchStatus.set(selection.watchStatus);
    this.selectedChannelIds.set([...selection.channelIds]);
    this.selectedGroupIds.set([...selection.groupIds]);
    this.applyFilter();
    this.analytics.trackFeatureAction('video_feed', 'filter_modal_apply', {
      status: selection.watchStatus,
      channelCount: selection.channelIds.length,
      groupCount: selection.groupIds.length,
    });
  }

  selectAll(): void {
    this.watchStatus.set('all');
    this.selectedChannelIds.set([]);
    this.selectedGroupIds.set([]);
    this.favouriteOnly.set(false);
    this.watchLaterOnly.set(false);
    this.applyFilter();
  }

  selectFavourite(): void {
    const next = !this.favouriteOnly();
    this.favouriteOnly.set(next);
    this.analytics.trackFeatureAction('video_feed', 'filter_status', {
      status: next ? 'favourite' : 'all',
    });
  }

  selectWatchLater(): void {
    const next = !this.watchLaterOnly();
    this.watchLaterOnly.set(next);
    this.analytics.trackFeatureAction('video_feed', 'filter_status', {
      status: next ? 'watch_later' : 'all',
    });
  }

  selectStatus(mode: 'watched' | 'unwatched' | 'in_progress'): void {
    const next: ContentFilterWatchStatus = this.watchStatus() === mode ? 'all' : mode;
    this.watchStatus.set(next);
    if (next === 'in_progress' && !this.favouriteOnly() && !this.watchLaterOnly() &&
        this.videos.inProgressLookupFailed()) {
      void this.videos.loadInProgressVideos(this.library.inProgressVideoIds(), true);
    }
    this.applyFilter();
    this.analytics.trackFeatureAction('video_feed', 'filter_status', { status: next });
  }

  selectGroup(groupId: string): void {
    const current = this.selectedGroupIds();
    const next = current.includes(groupId)
      ? current.filter((id) => id !== groupId)
      : [...current, groupId];
    this.selectedGroupIds.set(next);
    this.applyFilter();
    this.analytics.trackFeatureAction('video_feed', 'filter_group', { groupIds: next });
  }

  selectChannel(channelId: string): void {
    const current = this.selectedChannelIds();
    const next = current.includes(channelId)
      ? current.filter((id) => id !== channelId)
      : [...current, channelId];
    this.selectedChannelIds.set(next);
    this.applyFilter();
    this.analytics.trackFeatureAction('video_feed', 'filter_channel', { channelIds: next });
  }

  loadMore(): void {
    void this.videos.fetchVideos();
  }

  reload(): void {
    this.applyFilter();
    void this.videos.fetchShorts(true);
  }

  onShortsScroll(event: Event): void {
    const element = event.currentTarget as HTMLElement;
    const nearEnd =
      element.scrollLeft + element.clientWidth >= element.scrollWidth - 120;

    if (nearEnd && this.videos.shortsHasMore() && !this.videos.shortsLoading()) {
      void this.videos.fetchShorts();
    }
  }

  private applyFilter(): void {
    const subs = this.channels.subscribedIds();
    const cids = this.selectedChannelIds();
    const gids = this.selectedGroupIds();
    this.videos.setFilter({
      channelId: cids.length === 1 && gids.length === 0 ? cids[0] : null,
      channelIds: cids,
      groupIds: gids,
      category: 'All',
      subscribedIds: subs,
      onlySubscribed: subs.length > 0 && cids.length === 0 && gids.length === 0,
    });
  }
}

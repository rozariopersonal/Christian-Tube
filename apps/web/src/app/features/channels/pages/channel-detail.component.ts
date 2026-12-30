import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { Video, formatTimeAgo, formatViewCount } from '../../videos/models/video.model';
import { VideoService } from '../../videos/services/video.service';
import { Channel } from '../models/channel.model';
import { ChannelService } from '../services/channel.service';

type ChannelTab = 'home' | 'videos' | 'shorts' | 'streams' | 'about';
type ChannelSort = 'latest' | 'popular' | 'oldest';

@Component({
  selector: 'app-channel-detail',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    VideoCardComponent,
    InfiniteScrollTriggerDirective,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaSkeletonComponent,
    CaButtonComponent,
    CaChipComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="channel-detail max-width-box max-width-box--standard">
      @if (loading()) {
        <div class="channel-skeleton" aria-busy="true">
          <span class="sr-only" role="status" aria-live="polite">Loading channel...</span>
          <ca-skeleton preset="rect" height="160px" />
          <div class="channel-skeleton-head">
            <ca-skeleton preset="circle" width="80px" height="80px" />
            <div class="channel-skeleton-meta">
              <ca-skeleton preset="text" />
            </div>
          </div>
          <div class="video-grid">
            @for (n of [1, 2, 3, 4]; track n) {
              <ca-skeleton preset="videoCard" />
            }
          </div>
        </div>
      } @else if (!channel()) {
        @if (loadError()) {
          <ca-error-state
            title="Failed to load channel"
            message="Please check your connection and try again."
            (retry)="retryLoad()"
          />
        } @else {
          <ca-empty-state
            icon="tv_off"
            title="Channel not found."
            actionLabel="Retry"
            (actionClick)="retryLoad()"
          />
        }
      } @else {
        @if (channel()!.bannerUrl) {
          <img class="banner" [src]="channel()!.bannerUrl" [alt]="channel()!.title" (error)="$any($event.target).style.display='none'" />
        }

        <div class="header">
          <div class="header-left">
            @if (channel()!.avatarUrl) {
              <img class="avatar" [src]="channel()!.avatarUrl" [alt]="channel()!.title" (error)="$any($event.target).style.display='none'" />
            } @else {
              <span class="avatar fallback">
                {{ (channel()!.title || 'C').slice(0, 1).toUpperCase() }}
              </span>
            }
            <div class="header-meta">
              <h1 class="font-display">{{ channel()!.title }}</h1>
              <p class="sub">
                @if (channel()!.subscriberCount > 0) {
                  <span>{{ formatFollowers(channel()!.subscriberCount) }} followers · </span>
                }
                <span>{{ channel()!.videoCount }} {{ channel()!.videoCount === 1 ? 'video' : 'videos' }}</span>
              </p>
              @if (channel()!.description) {
                <button
                  type="button"
                  class="header-desc"
                  (click)="selectTab('about')"
                >
                  {{ channel()!.description }}
                </button>
              }
              <div class="header-actions">
                <ca-button
                  class="follow-btn"
                  [class.active]="!isSubscribed()"
                  [variant]="isSubscribed() ? 'outlined' : 'filled'"
                  size="sm"
                  [leadingIcon]="isSubscribed() ? 'check' : 'add'"
                  (clicked)="channelService.toggleSubscribe(channel()!.id)"
                >
                  {{ isSubscribed() ? 'Following' : 'Follow' }}
                </ca-button>
              </div>
            </div>
          </div>
        </div>

        <div class="tab-bar">
          <div class="tabs-left" role="tablist" aria-label="Channel sections">
            @for (tab of tabs; track tab) {
              <button
                type="button"
                class="tab-btn"
                role="tab"
                [attr.aria-selected]="activeTab() === tab"
                [class.active]="activeTab() === tab"
                (click)="selectTab(tab)"
              >
                {{ tab[0].toUpperCase() + tab.slice(1) }}
              </button>
            }
          </div>

          <div class="channel-search">
            <span class="material-symbols-rounded" aria-hidden="true">search</span>
            <input
              type="search"
              aria-label="Search channel videos"
              placeholder="Search channel..."
              [ngModel]="channelQuery()"
              (ngModelChange)="onSearchChange($event)"
            />
          </div>
        </div>

        @if (activeTab() === 'home') {
          @if (featuredVideo(); as feat) {
            <a class="featured-card" [routerLink]="['/watch', feat.id]">
              <img class="featured-thumb" [src]="feat.thumbnailUrl" [alt]="feat.title" (error)="$any($event.target).style.display='none'" />
              <div class="featured-meta">
                <span class="featured-badge">Latest</span>
                <h2 class="featured-title">{{ feat.title }}</h2>
                <p class="featured-sub">
                  @if (feat.viewCount > 0) {
                    {{ formatViews(feat.viewCount) }} ·
                  }
                  {{ formatTime(feat.publishedAt) }}
                </p>
                @if (feat.description) {
                  <p class="featured-desc">{{ feat.description }}</p>
                }
              </div>
            </a>
          }

          @if (homeVideos().length > 0) {
            <section class="home-section">
              <div class="section-head">
                <h3>Videos</h3>
                <button type="button" class="see-all" (click)="selectTab('videos')">See all</button>
              </div>
              <div class="video-grid">
                @for (v of homeVideos(); track v.id) {
                  <app-video-card [video]="v" />
                }
              </div>
            </section>
          }

          @if (homeShorts().length > 0) {
            <section class="home-section">
              <div class="section-head">
                <h3>Shorts</h3>
                <button type="button" class="see-all" (click)="selectTab('shorts')">See all</button>
              </div>
              <div class="shorts-strip">
                @for (s of homeShorts(); track s.id) {
                  <a class="short-tile" [routerLink]="['/shorts']" [queryParams]="{ shortId: s.id }">
                    <div class="short-thumb-wrap">
                      <img class="short-thumb" [src]="s.thumbnailUrl" [alt]="s.title" loading="lazy" (error)="$any($event.target).style.display='none'" />
                      @if (s.duration && s.duration !== '0:00') {
                        <span class="short-dur-badge">{{ s.duration }}</span>
                      }
                      <div class="short-overlay">
                        <span class="short-title">{{ s.title }}</span>
                        @if (s.viewCount > 0) {
                          <span class="short-stats">{{ formatViews(s.viewCount) }}</span>
                        }
                      </div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }
        } @else if (activeTab() === 'about') {
          <div class="about-card">
            <section class="about-section">
              <h3 class="about-heading">Description</h3>
              <p class="about-desc">{{ channel()!.description || 'No description provided.' }}</p>
            </section>
            <section class="about-section about-stats">
              <h3 class="about-heading">Stats</h3>
              <dl class="stats-list">
                <div class="stat-item">
                  <dt>Followers</dt>
                  <dd>{{ formatFollowers(channel()!.subscriberCount) }} followers</dd>
                </div>
                <div class="stat-item">
                  <dt>Videos</dt>
                  <dd>{{ channel()!.videoCount }} {{ channel()!.videoCount === 1 ? 'video' : 'videos' }}</dd>
                </div>
              </dl>
            </section>
          </div>
        } @else {
          @if (activeTab() === 'videos') {
            <div class="sort-row" role="group" aria-label="Sort videos">
              @for (s of sorts; track s.id) {
                <ca-chip
                  variant="choice"
                  size="sm"
                  [label]="s.label"
                  [selected]="sort() === s.id"
                  (clicked)="selectSort(s.id)"
                />
              }
            </div>
          }

          @if (tabLoading() && visibleItems().length === 0) {
            @if (activeTab() === 'shorts') {
              <div class="shorts-grid" aria-busy="true">
                <span class="sr-only" role="status" aria-live="polite">Loading shorts...</span>
                @for (n of [1, 2, 3, 4, 5, 6]; track n) {
                  <ca-skeleton preset="rect" height="260px" />
                }
              </div>
            } @else {
              <div class="video-grid" aria-busy="true">
                <span class="sr-only" role="status" aria-live="polite">Loading {{ activeTab() }}...</span>
                @for (n of [1, 2, 3, 4]; track n) {
                  <ca-skeleton preset="videoCard" />
                }
              </div>
            }
          } @else if (activeTab() === 'shorts') {
            <div class="shorts-grid">
              @for (s of visibleItems(); track s.id) {
                <a class="short-tile" [routerLink]="['/shorts']" [queryParams]="{ shortId: s.id }">
                  <div class="short-thumb-wrap">
                    <img class="short-thumb" [src]="s.thumbnailUrl" [alt]="s.title" loading="lazy" (error)="$any($event.target).style.display='none'" />
                    @if (s.duration && s.duration !== '0:00') {
                      <span class="short-dur-badge">{{ s.duration }}</span>
                    }
                    <div class="short-overlay">
                      <span class="short-title">{{ s.title }}</span>
                      @if (s.viewCount > 0) {
                        <span class="short-stats">{{ formatViews(s.viewCount) }}</span>
                      }
                    </div>
                  </div>
                </a>
              }
            </div>
          } @else {
            <div class="video-grid">
              @for (v of visibleItems(); track v.id) {
                <app-video-card [video]="v" />
              }
            </div>
          }

          @if (visibleItems().length === 0 && !tabLoading()) {
            <ca-empty-state icon="video_library" [title]="'No ' + activeTab() + ' found.'" />
          }

          @if (hasMore()) {
            <div
              class="load-more-wrap"
              appInfiniteScrollTrigger
              [disabled]="tabLoading()"
              (triggered)="loadTabPage(false)"
            >
              @if (tabLoading()) {
                <span class="loading-more" role="status" aria-live="polite">Loading more...</span>
              }
            </div>
          }
        }
      }
    </div>
  `,
  styles: [
    `
      .channel-detail {
        padding-top: 16px;
        padding-bottom: 40px;
      }

      .banner {
        width: 100%;
        height: clamp(110px, 22vw, 190px);
        object-fit: cover;
        border-radius: var(--radius-lg);
        margin-bottom: 18px;
      }

      .header {
        margin-bottom: 18px;
      }

      .header-left {
        display: flex;
        align-items: flex-start;
        gap: 18px;
      }

      .avatar {
        width: 96px;
        height: 96px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      @media (max-width: 599px) {
        .avatar {
          width: 68px;
          height: 68px;
        }
      }

      .avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 32px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .header-meta {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }

      .header h1 {
        margin: 0;
        font-size: 26px;
        font-weight: 700;
        line-height: 1.2;
      }

      .sub {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: 13px;
      }

      .header-desc {
        margin: 0;
        padding: 0;
        text-align: left;
        font-size: 13px;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 1;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .header-actions {
        margin-top: 4px;
      }

      .follow-btn {
        min-height: 36px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
      }

      .follow-btn.active {
        background-color: var(--accent-text);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .follow-icon {
        font-size: 16px;
      }

      .tab-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        border-bottom: 1px solid var(--surface-border);
        margin-bottom: 18px;
      }

      .tabs-left {
        display: flex;
        gap: 4px;
        overflow-x: auto;
      }

      .tab-btn {
        padding: 10px 14px;
        font-size: 14px;
        font-weight: 600;
        color: var(--on-surface-muted);
        border-bottom: 2px solid transparent;
        white-space: nowrap;
      }

      .tab-btn.active {
        color: var(--accent-text);
        border-bottom-color: var(--accent);
      }
.tab-btn:focus-visible,
.header-desc:focus-visible,
.see-all:focus-visible,
.featured-card:focus-visible,
.short-tile:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .tab-btn:active,
      .see-all:active {
        opacity: 0.78;
      }

      @media (hover: hover) {
        .tab-btn:hover:not(.active) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }

        .see-all:hover,
        .header-desc:hover {
          text-decoration: underline;
        }

        .featured-card:hover {
          border-color: var(--surface-border-strong);
        }

        .short-tile:hover .short-title {
          color: var(--accent-text);
        }
      }

      .channel-search {
        display: flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 10px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        margin-bottom: 4px;
        flex: 1 1 160px;
        max-width: 260px;
      }

      .channel-search:focus-within {
        border-color: var(--accent);
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .channel-search .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .channel-search input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        font-size: 13px;
      }

      .sort-row {
        display: flex;
        gap: 8px;
        margin-bottom: 16px;
      }

      .featured-card {
        display: grid;
        grid-template-columns: 1fr;
        gap: 16px;
        padding: 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        margin-bottom: 24px;
      }

      @media (min-width: 768px) {
        .featured-card {
          grid-template-columns: clamp(240px, 36vw, 360px) 1fr;
        }
      }

      .featured-thumb {
        width: 100%;
        aspect-ratio: 16 / 9;
        object-fit: cover;
        border-radius: var(--radius-sm);
      }

      .featured-meta {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }

      .featured-badge {
        align-self: flex-start;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 11px;
        font-weight: 700;
      }

      .featured-title {
        margin: 0;
        font-size: 17px;
        font-weight: 700;
      }

      .featured-sub,
      .featured-desc {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .featured-desc {
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .home-section {
        margin-bottom: 28px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }

      .section-head h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .see-all {
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
      }

      .shorts-strip {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(140px, 170px);
        gap: 12px;
        overflow-x: auto;
      }

      .shorts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 12px;
      }

      .short-tile {
        display: block;
        border-radius: var(--radius-md);
      }

      .short-thumb-wrap {
        position: relative;
        aspect-ratio: 9 / 16;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .short-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .short-dur-badge {
        position: absolute;
        top: 6px;
        right: 6px;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        background: color-mix(in srgb, var(--scrim) 52%, transparent);
        backdrop-filter: blur(var(--blur-sm));
        -webkit-backdrop-filter: blur(var(--blur-sm));
        border: var(--border-hairline) solid color-mix(in srgb, var(--on-scrim) 18%, transparent);
        color: var(--on-scrim);
        font-size: var(--text-label-sm);
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .short-overlay {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 28px 8px 8px;
        background: linear-gradient(
          to bottom,
          transparent 0%,
          color-mix(in srgb, var(--scrim) 82%, transparent) 100%
        );
      }

      .short-title {
        font-size: 12px;
        font-weight: 600;
        line-height: 1.3;
        color: var(--on-scrim);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .short-stats {
        font-size: 11px;
        color: var(--on-scrim-muted);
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

      .about-card {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .about-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .about-heading {
        margin: 0;
        font-size: var(--text-title-sm);
        font-weight: 700;
        color: var(--on-surface);
      }

      .about-desc {
        margin: 0;
        white-space: pre-wrap;
        line-height: 1.5;
        color: var(--on-surface);
      }

      .about-stats {
        padding-top: 16px;
        border-top: var(--border-hairline) solid var(--surface-border);
      }

      .stats-list {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 16px 32px;
      }

      .stat-item {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .stat-item dt {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .stat-item dd {
        margin: 0;
        font-size: var(--text-body-md);
        font-weight: 600;
        color: var(--on-surface);
      }

      .channel-skeleton {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }

      .channel-skeleton-head {
        display: flex;
        align-items: center;
        gap: 16px;
      }

      .channel-skeleton-meta {
        flex: 1;
        max-width: 320px;
      }

      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }

      .load-more-wrap {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 24px;
      }

      .loading-more {
        text-align: center;
        color: var(--on-surface-muted);
        padding: 24px 0;
      }
    `,
  ],
})
export class ChannelDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly videoService = inject(VideoService);
  readonly channelService = inject(ChannelService);
  readonly screen = inject(ScreenClassService);

  readonly tabs: readonly ChannelTab[] = [
    'home',
    'videos',
    'shorts',
    'streams',
    'about',
  ];
  readonly sorts: readonly { id: ChannelSort; label: string }[] = [
    { id: 'latest', label: 'Latest' },
    { id: 'popular', label: 'Popular' },
    { id: 'oldest', label: 'Oldest' },
  ];

  readonly channel = signal<Channel | null>(null);
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<boolean>(false);
  readonly activeTab = signal<ChannelTab>('home');
  readonly sort = signal<ChannelSort>('latest');
  readonly channelQuery = signal<string>('');

  readonly items = signal<Video[]>([]);
  readonly homeVideos = signal<Video[]>([]);
  readonly homeShorts = signal<Video[]>([]);
  readonly tabLoading = signal<boolean>(false);
  readonly hasMore = signal<boolean>(true);

  private channelId = '';
  private offset = 0;
  private readonly limit = 24;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isSubscribed = computed(() => {
    const id = this.channel()?.id;
    return id ? this.channelService.subscribedIds().includes(id) : false;
  });

  readonly featuredVideo = computed(() => this.homeVideos()[0] ?? null);

  readonly visibleItems = computed(() => {
    if (this.activeTab() === 'streams') {
      return this.items().filter(
        (v) => v.isLive || (v.duration ?? '').toLowerCase().includes('live'),
      );
    }
    return this.items();
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
    void this.channelService.loadSubscriptions();
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (!id) return;
      this.channelId = id;
      void this.loadChannel(id);
    });
  }

  retryLoad(): void {
    if (!this.channelId) return;
    void this.loadChannel(this.channelId);
  }

  private async loadChannel(id: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    this.activeTab.set('home');
    this.channelQuery.set('');
    try {
      const ch = await this.channelService.fetchChannelDetails(id);
      this.channel.set(ch);
      const [vids, shorts] = await Promise.all([
        this.videoService.queryVideos({ channelId: id, type: 'VIDEO', limit: 8, offset: 0 }),
        this.videoService.queryVideos({ channelId: id, type: 'SHORT', limit: 8, offset: 0 }),
      ]);
      this.homeVideos.set(vids);
      this.homeShorts.set(shorts);
    } catch {
      this.channel.set(null);
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  selectTab(tab: ChannelTab): void {
    this.activeTab.set(tab);
    if (tab === 'videos' || tab === 'shorts' || tab === 'streams') {
      void this.loadTabPage(true);
    }
  }

  selectSort(nextSort: ChannelSort): void {
    this.userSelectedSort = true;
    this.sort.set(nextSort);
    void this.loadTabPage(true);
  }

  private tabRequestId = 0;
  private userSelectedSort = false;

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }

  onSearchChange(q: string): void {
    this.channelQuery.set(q);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    const trimmed = q.trim();
    if (!trimmed) {
      this.userSelectedSort = false;
    } else if (trimmed.length < 3) {
      return;
    }
    this.searchTimer = setTimeout(() => {
      if (this.activeTab() === 'home' || this.activeTab() === 'about') {
        this.activeTab.set('videos');
      }
      void this.loadTabPage(true);
    }, 450);
  }

  async loadTabPage(refresh: boolean): Promise<void> {
    if (!this.channelId) return;
    if (!refresh && (this.tabLoading() || !this.hasMore())) return;
    const reqId = ++this.tabRequestId;
    if (refresh) {
      this.offset = 0;
      this.hasMore.set(true);
    }

    this.tabLoading.set(true);
    try {
      const type = this.activeTab() === 'shorts' ? 'SHORT' : 'VIDEO';
      const q = this.channelQuery().trim();
      const effectiveSort =
        q && !this.userSelectedSort
          ? 'relevance'
          : this.activeTab() === 'videos'
            ? this.sort()
            : 'latest';
      const batch = await this.videoService.queryVideos({
        channelId: this.channelId,
        type,
        sort: effectiveSort,
        search: q || undefined,
        limit: this.limit,
        offset: this.offset,
      });
      if (reqId !== this.tabRequestId) return;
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
    } catch {
      if (reqId === this.tabRequestId) {
        this.hasMore.set(false);
      }
    } finally {
      if (reqId === this.tabRequestId) {
        this.tabLoading.set(false);
      }
    }
  }

  formatFollowers(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  }

  formatViews(n: number): string {
    return formatViewCount(n);
  }

  formatTime(iso: string): string {
    return formatTimeAgo(iso);
  }
}

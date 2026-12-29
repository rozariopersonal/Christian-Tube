import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { CaSearchBarComponent } from '../../../shared/ui/inputs/ca-search-bar.component';
import { CaSelectComponent, CaSelectOption } from '../../../shared/ui/inputs/ca-select.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { AudioSeries, AudioTrack, formatDuration } from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

const DESC_EXPAND_THRESHOLD = 140;
const MAX_BG_PAGES = 20;

@Component({
  selector: 'app-audio-series-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    CaButtonComponent,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaSkeletonComponent,
    CaSearchBarComponent,
    CaSelectComponent,
  ],
  template: `
    <div class="series-detail max-width-box">
      @if (loading()) {
        <div class="series-skeleton" role="status" aria-label="Loading series">
          <div class="hero-skeleton">
            <ca-skeleton preset="rect" width="140px" height="140px" />
            <div class="hero-skeleton-meta">
              <ca-skeleton preset="text" />
            </div>
          </div>
          <div class="tracks-skeleton">
            @for (n of skeletonItems; track n) {
              <ca-skeleton preset="listTile" />
            }
          </div>
        </div>
      } @else if (error()) {
        <ca-error-state
          title="Could not load series"
          [message]="error() ?? ''"
          (retry)="retryLoad()"
        />
      } @else if (!series()) {
        <ca-empty-state
          icon="album"
          title="Audio series not found."
          actionLabel="Retry"
          (actionClick)="retryLoad()"
        />
      } @else {
        <header class="series-hero">
          @if (heroCover() && !heroCoverFailed()) {
            <img
              class="hero-cover"
              [src]="heroCover()"
              [alt]="series()!.title"
              (error)="heroCoverFailed.set(true)"
            />
          } @else {
            <div class="hero-cover hero-cover-fallback" aria-hidden="true">
              <span class="material-symbols-rounded">album</span>
            </div>
          }
          <div class="hero-meta">
            <h1 class="font-display">{{ series()!.title }}</h1>
            <p class="speaker">
              @if (series()!.speaker) {
                <span>{{ series()!.speaker }} · </span>
              }
              {{ series()!.totalTracks ?? series()!.trackCount }} tracks
            </p>
            @if (series()!.description; as desc) {
              <p class="desc" [class.clamped]="!descExpanded() && isLongDescription(desc)">
                {{ desc }}
              </p>
              @if (isLongDescription(desc)) {
                <button
                  type="button"
                  class="desc-toggle"
                  [attr.aria-expanded]="descExpanded()"
                  (click)="descExpanded.set(!descExpanded())"
                >
                  {{ descExpanded() ? 'Show less' : 'Show more' }}
                </button>
              }
            }
            <div class="hero-actions">
              @if (series()!.tracks.length > 0) {
                <ca-button
                  variant="filled"
                  size="md"
                  leadingIcon="play_arrow"
                  (clicked)="playAll()"
                >
                  Play All
                </ca-button>
              }
              <ca-button
                class="share-btn"
                variant="outlined"
                size="md"
                leadingIcon="share"
                (clicked)="shareSeries()"
              >
                {{ shareSeriesLabel() }}
              </ca-button>
            </div>
          </div>
        </header>

        <div class="series-toolbar">
          <ca-search-bar
            class="search-box-bar"
            placeholder="Search tracks..."
            ariaLabel="Search tracks"
            [value]="searchQuery()"
            (valueChange)="onSearchChange($event)"
          />
          <ca-select
            class="sort-select"
            [options]="sortOptions"
            [value]="sort()"
            (valueChange)="onSortChange($event)"
          />
        </div>

        @if (series()!.tracks.length === 0) {
          @if (searchQuery().trim()) {
            <ca-empty-state
              icon="search_off"
              title="No matching tracks"
              [description]="'No tracks match &quot;' + searchQuery().trim() + '&quot;.'"
            />
          } @else {
            <ca-empty-state
              icon="queue_music"
              title="No tracks in this series yet."
            />
          }
        } @else {
          <div class="tracks-list">
            @for (track of series()!.tracks; track track.id; let i = $index) {
              <div
                class="track-row"
                [class.active]="player.currentTrack()?.id === track.id"
              >
                <button
                  type="button"
                  class="track-main"
                  [attr.aria-current]="player.currentTrack()?.id === track.id ? 'true' : null"
                  (click)="playTrack(track)"
                >
                  @if (track.thumbnailUrl || track.coverUrl; as thumb) {
                    <img
                      class="track-thumb"
                      [src]="thumb"
                      [alt]="track.title"
                      loading="lazy"
                    />
                  } @else {
                    <span class="track-num">{{ i + 1 }}</span>
                  }
                  <div class="track-info">
                    <span class="track-title">{{ track.title }}</span>
                    <span class="track-sub">
                      @if (formatDate(track.publishedAt); as pub) {
                        <span>{{ pub }}</span>
                        @if (track.durationSeconds > 0) {
                          <span> · </span>
                        }
                      }
                      @if (track.durationSeconds > 0) {
                        <span class="track-duration-badge">
                          <span class="material-symbols-rounded" aria-hidden="true">schedule</span>
                          @if (player.getSavedPosition(track.id) > 0) {
                            <span class="track-remaining">
                              {{ formatTime(player.getRemainingSeconds(track.id, track.durationSeconds)) }} left
                            </span>
                          } @else {
                            <span>{{ formatTime(track.durationSeconds) }}</span>
                          }
                        </span>
                      }
                    </span>
                  </div>
                  <span class="material-symbols-rounded filled play-icon" aria-hidden="true">
                    {{
                      player.currentTrack()?.id === track.id
                        ? player.isPlaying()
                          ? 'pause_circle'
                          : 'equalizer'
                        : 'play_circle'
                    }}
                  </span>
                </button>

                <div class="track-actions">
                  <button
                    type="button"
                    class="icon-btn row-action-btn"
                    title="Play Now"
                    [attr.aria-label]="'Play Now: ' + track.title"
                    (click)="playNow(track)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">bolt</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn row-action-btn"
                    title="Play Next"
                    [attr.aria-label]="'Play Next: ' + track.title"
                    (click)="playNext(track)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn row-action-btn"
                    title="Add to Queue"
                    [attr.aria-label]="'Add to Queue: ' + track.title"
                    (click)="addToQueue(track)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
                  </button>
                  @if (track.youtubeVideoId) {
                    <button
                      type="button"
                      class="icon-btn row-action-btn"
                      title="Watch Video"
                      [attr.aria-label]="'Watch Video: ' + track.title"
                      (click)="watchVideo(track)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">smart_display</span>
                    </button>
                  }
                  <button
                    type="button"
                    class="icon-btn row-action-btn"
                    title="Share"
                    [attr.aria-label]="'Share: ' + track.title"
                    (click)="shareTrack(track)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">share</span>
                  </button>
                </div>

                @if (player.getTrackProgress(track.id, track.durationSeconds) > 0) {
                  <div class="resume-bar-track">
                    <div
                      class="resume-bar-fill"
                      [style.width.%]="player.getTrackProgress(track.id, track.durationSeconds)"
                    ></div>
                  </div>
                }
              </div>
            }
          </div>
        }
        @if (series()!.hasMore) {
          <div #loadMoreSentinel class="load-more-wrap">
            <ca-button
              variant="outlined"
              size="md"
              [loading]="loadingMore()"
              [disabled]="loadingMore()"
              (clicked)="loadMore()"
            >
              {{ loadingMore() ? 'Loading...' : 'Load more tracks' }}
            </ca-button>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .series-detail {
        padding-top: 16px;
        padding-bottom: 90px;
      }

      .series-hero {
        display: flex;
        gap: 20px;
        flex-wrap: wrap;
        align-items: center;
        margin-bottom: 24px;
      }

      .hero-cover {
        width: 140px;
        height: 140px;
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-lg);
        background-color: var(--surface-variant);
        box-shadow: var(--shadow-2);
        object-fit: cover;
        flex-shrink: 0;
      }

      .hero-cover-fallback {
        display: grid;
        place-items: center;
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--accent-text);
      }

      .hero-cover-fallback .material-symbols-rounded {
        font-size: var(--icon-xxl);
      }

      .series-skeleton {
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
      }

      .hero-skeleton {
        display: flex;
        gap: var(--space-5);
        align-items: center;
        flex-wrap: wrap;
      }

      .hero-skeleton ca-skeleton {
        border-radius: var(--radius-lg);
        overflow: hidden;
      }

      .hero-skeleton-meta {
        flex: 1;
        min-width: 200px;
      }

      .tracks-skeleton {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .hero-meta {
        flex: 1;
        min-width: 200px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }

      .hero-meta h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        line-height: 1.25;
      }

      .speaker {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: 13px;
      }

      .desc {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .desc.clamped {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .desc-toggle {
        background: transparent;
        border: none;
        padding: 0;
        color: var(--accent-text);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        border-radius: var(--radius-xs);
      }

      .hero-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }

      .share-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .share-btn .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      .series-toolbar {
        display: flex;
        gap: 10px;
        align-items: center;
        margin-bottom: var(--space-4);
        flex-wrap: wrap;
      }

      .series-toolbar .search-box {
        flex: 1 1 180px;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        height: 40px;
        padding: 0 var(--space-3);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .series-toolbar .search-box:focus-within {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .series-toolbar .search-box input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
      }

      .sort-select {
        height: 40px;
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .tracks-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .track-row {
        position: relative;
        overflow: hidden;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-2) 10px var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .track-row.active {
        border-color: color-mix(in srgb, var(--accent) 45%, transparent);
        background-color: var(--accent-soft);
      }

      .track-row.active::before {
        content: '';
        position: absolute;
        left: 0;
        top: 10px;
        bottom: 10px;
        width: var(--border-accent-bar);
        border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
        background-color: var(--accent);
      }

      .track-row.active .track-title {
        color: var(--accent-text);
      }

      .track-main:active,
      .row-action-btn:active {
        background-color: var(--surface-variant);
      }

      .track-main:focus-visible,
      .desc-toggle:focus-visible,
      .sort-select:focus-visible,
      .row-action-btn:focus-visible,
      .pill-chip:focus-visible,
      .share-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .track-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-1) 0;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }

      .track-num {
        width: 24px;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        text-align: center;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .track-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .track-title {
        font-size: var(--text-body-md);
        font-weight: 600;
        line-height: 1.32;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .track-sub {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .track-duration-badge {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        font-variant-numeric: tabular-nums;
      }

      .track-duration-badge .material-symbols-rounded {
        font-size: var(--icon-xs);
      }

      .track-remaining {
        color: var(--accent-text);
        font-weight: 600;
      }

      .play-icon {
        color: var(--accent);
        flex-shrink: 0;
      }

      .track-thumb {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        object-fit: cover;
        flex-shrink: 0;
      }

      .track-actions {
        display: flex;
        align-items: center;
        gap: var(--space-0-5);
        flex-shrink: 0;
      }

      .row-action-btn {
        width: 36px;
        height: 36px;
        color: var(--on-surface-muted);
      }

      .row-action-btn .material-symbols-rounded {
        font-size: 19px;
      }

      @media (hover: hover) {
        .track-row:hover {
          background-color: var(--surface-hover);
        }

        .desc-toggle:hover {
          text-decoration: underline;
        }

        .share-btn:hover,
        .sort-select:hover,
        .row-action-btn:hover {
          background-color: var(--surface-hover);
        }

        .pill-chip:not(:disabled):hover {
          background-color: var(--surface-hover);
        }
      }

      @media (pointer: coarse) {
        .row-action-btn {
          width: var(--control-md);
          height: var(--control-md);
        }

        .pill-chip,
        .sort-select,
        .series-toolbar .search-box {
          min-height: var(--control-md);
        }
      }

      @media (max-width: 479px) {
        .track-row {
          flex-wrap: wrap;
        }

        .track-main {
          flex-basis: 100%;
        }

        .track-actions {
          width: 100%;
          justify-content: flex-end;
        }
      }

      .resume-bar-track {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 2px;
        background-color: var(--surface-border);
      }

      .resume-bar-fill {
        height: 100%;
        background-color: var(--accent);
      }

      .load-more-wrap {
        display: flex;
        justify-content: center;
        padding: 16px 0;
      }
    `,
  ],
})
export class AudioSeriesDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(AudioLibraryService);
  readonly player = inject(AudioPlayerService);

  readonly series = signal<AudioSeries | null>(null);
  readonly loading = signal<boolean>(true);
  readonly loadingMore = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly descExpanded = signal<boolean>(false);
  readonly heroCoverFailed = signal<boolean>(false);
  readonly shareSeriesLabel = signal<string>('Share Series');
  readonly searchQuery = signal<string>('');
  readonly sort = signal<'newest' | 'oldest' | 'az'>('newest');
  readonly sortOptions: readonly CaSelectOption<'newest' | 'oldest' | 'az'>[] = [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'az', label: 'A–Z' },
  ];
  readonly skeletonItems = [1, 2, 3, 4, 5];
  private currentPage = 1;
  private activeSeriesId = '';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private observer: IntersectionObserver | null = null;
  formatTime = formatDuration;

  @ViewChild('loadMoreSentinel')
  set loadMoreSentinel(el: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    this.observer = null;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void this.loadMore();
        }
      },
      { rootMargin: '200px' },
    );
    this.observer.observe(el.nativeElement);
  }

  heroCover(): string | undefined {
    const s = this.series();
    if (!s) return undefined;
    return s.channelThumbnail || s.coverUrl;
  }

  isLongDescription(desc: string): boolean {
    return desc.trim().length > DESC_EXPAND_THRESHOLD;
  }

  formatDate(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.activeSeriesId = id;
        this.descExpanded.set(false);
        void this.load(id);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.observer?.disconnect();
  }

  onSearchChange(q: string): void {
    this.searchQuery.set(q);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      if (this.activeSeriesId) void this.load(this.activeSeriesId);
    }, 300);
  }

  onSortChange(nextSort: 'newest' | 'oldest' | 'az'): void {
    this.sort.set(nextSort);
    if (this.activeSeriesId) void this.load(this.activeSeriesId);
  }

  retryLoad(): void {
    if (this.activeSeriesId) {
      void this.load(this.activeSeriesId);
    }
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.heroCoverFailed.set(false);
    this.currentPage = 1;
    try {
      const data = await this.library.fetchSeriesPage(
        id,
        1,
        50,
        this.sort(),
        this.searchQuery(),
      );
      this.series.set(data);
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'Unable to load audio series.',
      );
      this.series.set(null);
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    const cur = this.series();
    if (!cur || !cur.hasMore || this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      const next = await this.library.fetchSeriesPage(
        cur.id,
        this.currentPage + 1,
        50,
        this.sort(),
        this.searchQuery(),
      );
      if (next) {
        this.currentPage += 1;
        this.series.set({
          ...cur,
          hasMore: next.hasMore,
          tracks: [...cur.tracks, ...next.tracks],
        });
      }
    } finally {
      this.loadingMore.set(false);
    }
  }

  playAll(): void {
    const cur = this.series();
    if (!cur || cur.tracks.length === 0) return;
    this.player.playTrack(cur.tracks[0], cur.tracks);
    if (cur.hasMore) {
      void this.expandQueueInBackground(cur);
    }
  }

  private async expandQueueInBackground(seriesSnapshot: AudioSeries): Promise<void> {
    const allTracks = [...seriesSnapshot.tracks];
    const seen = new Set(allTracks.map((t) => t.id));
    let page = this.currentPage + 1;
    let hasMore = Boolean(seriesSnapshot.hasMore);

    while (hasMore && page <= MAX_BG_PAGES) {
      const next = await this.library.fetchSeriesPage(
        seriesSnapshot.id,
        page,
        50,
        this.sort(),
        this.searchQuery(),
      );
      if (!next || next.tracks.length === 0) break;
      for (const t of next.tracks) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          allTracks.push(t);
        }
      }
      hasMore = Boolean(next.hasMore);
      page += 1;
    }

    this.player.updateQueueForSeries(seriesSnapshot.id, allTracks);
  }

  playTrack(track: AudioTrack): void {
    const tracks = this.series()?.tracks ?? [];
    this.player.playTrack(track, tracks);
  }

  playNow(track: AudioTrack): void {
    this.player.playNow(track);
  }

  playNext(track: AudioTrack): void {
    this.player.playNext(track);
  }

  addToQueue(track: AudioTrack): void {
    this.player.addToQueue(track);
  }

  watchVideo(track: AudioTrack): void {
    if (!track.youtubeVideoId) return;
    const savedPos = Math.floor(
      this.player.currentTrack()?.id === track.id
        ? this.player.position()
        : this.player.getSavedPosition(track.id),
    );
    void this.router.navigate(['/watch', track.youtubeVideoId], {
      queryParams: savedPos > 0 ? { start: savedPos } : undefined,
    });
  }

  async shareSeries(): Promise<void> {
    const s = this.series();
    if (!s) return;
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/audio/series/${s.id}`
        : `/audio/series/${s.id}`;
    const text = s.title;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: s.title, text, url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        this.shareSeriesLabel.set('Copied');
        setTimeout(() => this.shareSeriesLabel.set('Share Series'), 2000);
      }
    } catch {
      // ignore cancel
    }
  }

  async shareTrack(track: AudioTrack): Promise<void> {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/audio/series/${track.seriesId}`
        : `/audio/series/${track.seriesId}`;
    const text = `${track.title}${track.speaker ? ` — ${track.speaker}` : ''}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: track.title, text, url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text}\n${url}`);
      }
    } catch {
      // ignore cancel
    }
  }
}

import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AudioSeries, AudioTrack, formatDuration } from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-audio-series-detail',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="series-detail max-width-box">
      @if (loading()) {
        <p class="status-msg">Loading series...</p>
      } @else if (!series()) {
        <p class="status-msg">Audio series not found.</p>
      } @else {
        <header class="series-hero">
          @if (heroCover(); as img) {
            <img class="hero-cover" [src]="img" [alt]="series()!.title" />
          }
          <div class="hero-meta">
            <h1 class="font-display">{{ series()!.title }}</h1>
            <p class="speaker">{{ series()!.totalTracks ?? series()!.trackCount }} tracks</p>
            @if (series()!.description) {
              <p class="desc">{{ series()!.description }}</p>
            }
            @if (series()!.tracks.length > 0) {
              <button
                type="button"
                class="pill-chip active"
                (click)="playTrack(series()!.tracks[0])"
              >
                <span class="material-symbols-rounded filled">play_arrow</span>
                Play All
              </button>
            }
          </div>
        </header>

        <div class="series-toolbar">
          <div class="search-box">
            <span class="material-symbols-rounded">search</span>
            <input
              type="search"
              placeholder="Search tracks..."
              [ngModel]="searchQuery()"
              (ngModelChange)="onSearchChange($event)"
            />
          </div>
          <select
            class="sort-select"
            aria-label="Sort tracks"
            [ngModel]="sort()"
            (ngModelChange)="onSortChange($event)"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="az">A–Z</option>
          </select>
        </div>

        <div class="tracks-list">
          @for (track of series()!.tracks; track track.id; let i = $index) {
            <button
              type="button"
              class="track-row"
              [class.active]="player.currentTrack()?.id === track.id"
              (click)="playTrack(track)"
            >
              @if (track.thumbnailUrl || track.coverUrl; as thumb) {
                <img class="track-thumb" [src]="thumb" [alt]="track.title" loading="lazy" />
              } @else {
                <span class="track-num">{{ i + 1 }}</span>
              }
              <div class="track-info">
                <span class="track-title">{{ track.title }}</span>
              </div>
              <span class="track-dur">{{ formatTime(track.durationSeconds) }}</span>
              <span class="material-symbols-rounded filled play-icon">
                {{
                  player.currentTrack()?.id === track.id && player.isPlaying()
                    ? 'pause_circle'
                    : 'play_circle'
                }}
              </span>
            </button>
          }
        </div>
        @if (series()!.hasMore) {
          <div #loadMoreSentinel class="load-more-wrap">
            <button
              type="button"
              class="pill-chip"
              [disabled]="loadingMore()"
              (click)="loadMore()"
            >
              {{ loadingMore() ? 'Loading...' : 'Load more tracks' }}
            </button>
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
        border-radius: var(--radius-md);
        object-fit: cover;
        flex-shrink: 0;
      }

      .hero-meta {
        flex: 1;
        min-width: 220px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }

      .hero-meta h1 {
        margin: 0;
        font-size: 22px;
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
      }

      .series-toolbar {
        display: flex;
        gap: 10px;
        align-items: center;
        margin-bottom: 16px;
        flex-wrap: wrap;
      }

      .series-toolbar .search-box {
        flex: 1;
        min-width: 180px;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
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
        padding: 0 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
      }

      .tracks-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .track-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: left;
      }

      .track-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .track-num {
        width: 24px;
        font-size: 13px;
        color: var(--on-surface-muted);
        text-align: center;
      }

      .track-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .track-title {
        font-size: 14px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .track-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .track-dur {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .play-icon {
        color: var(--accent);
      }

      .track-thumb {
        width: 44px;
        height: 44px;
        border-radius: 8px;
        object-fit: cover;
        flex-shrink: 0;
      }

      .load-more-wrap {
        display: flex;
        justify-content: center;
        padding: 16px 0;
      }

      .status-msg {
        text-align: center;
        padding: 40px 0;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class AudioSeriesDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly library = inject(AudioLibraryService);
  readonly player = inject(AudioPlayerService);

  readonly series = signal<AudioSeries | null>(null);
  readonly loading = signal<boolean>(true);
  readonly loadingMore = signal<boolean>(false);
  readonly searchQuery = signal<string>('');
  readonly sort = signal<'newest' | 'oldest' | 'az'>('newest');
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

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.activeSeriesId = id;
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

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.currentPage = 1;
    this.series.set(
      await this.library.fetchSeriesPage(
        id,
        1,
        50,
        this.sort(),
        this.searchQuery(),
      ),
    );
    this.loading.set(false);
  }

  async loadMore(): Promise<void> {
    const cur = this.series();
    if (!cur || !cur.hasMore || this.loadingMore()) return;
    this.loadingMore.set(true);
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
    this.loadingMore.set(false);
  }

  playTrack(track: AudioTrack): void {
    const tracks = this.series()?.tracks ?? [];
    this.player.playTrack(track, tracks);
  }
}

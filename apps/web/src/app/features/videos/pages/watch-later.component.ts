import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';

@Component({
  selector: 'app-watch-later-page',
  standalone: true,
  imports: [RouterLink, FormsModule, VideoCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="library-page max-width-box max-width-box--standard">
      <header class="page-head">
        <div>
          <h1 class="font-display">Watch Later</h1>
          <p class="sub" aria-live="polite">
            @if (normalizedQuery()) {
              {{ filteredVideos().length }} of {{ library.watchLater().length }}
              saved {{ library.watchLater().length === 1 ? 'video' : 'videos' }}
            } @else {
              {{ library.watchLater().length }} saved
              {{ library.watchLater().length === 1 ? 'video' : 'videos' }}
            }
          </p>
        </div>
        @if (library.watchLater().length > 0) {
          <div class="head-actions">
            <button
              type="button"
              class="pill-chip active"
              aria-label="Play all Watch Later videos"
              (click)="playAll()"
            >
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">play_arrow</span>
              Play All
            </button>
            <button
              type="button"
              class="pill-chip"
              aria-label="Queue all Watch Later videos"
              (click)="queueAll()"
            >
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">queue_music</span>
              Queue All
            </button>
          </div>
        }
      </header>

      @if (recentlyRemoved(); as removed) {
        <div class="undo-banner" role="status" aria-live="polite">
          <span class="undo-text">
            Removed <strong>{{ removed.title }}</strong> from Watch Later.
          </span>
          <div class="undo-actions">
            <button type="button" class="pill-chip active undo-btn" (click)="undoRemove()">
              Undo
            </button>
            <button
              type="button"
              class="icon-btn small-btn"
              aria-label="Dismiss undo notice"
              (click)="recentlyRemoved.set(null)"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          </div>
        </div>
      }

      @if (library.watchLater().length > 0) {
        <div class="filter-bar" role="search">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            class="search-input"
            placeholder="Filter saved videos..."
            aria-label="Filter Watch Later videos"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
          />
          @if (searchQuery()) {
            <button
              type="button"
              class="icon-btn small-btn"
              aria-label="Clear filter"
              (click)="searchQuery.set('')"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
      }

      @if (library.watchLater().length === 0) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">watch_later</span>
          <h2>No saved videos</h2>
          <p class="muted">Save sermons or videos to Watch Later from any card or watch page.</p>
          <a class="pill-chip active" routerLink="/feed">Browse Videos</a>
        </div>
      } @else if (filteredVideos().length === 0) {
        <div class="state-card" role="status">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">search_off</span>
          <h2>No matching videos</h2>
          <p class="muted">No saved videos match "{{ searchQuery().trim() }}".</p>
          <button type="button" class="pill-chip" (click)="searchQuery.set('')">
            Clear filter
          </button>
        </div>
      } @else {
        <div class="video-grid" role="list" aria-label="Watch Later videos">
          @for (video of filteredVideos(); track video.id) {
            <div class="saved-item" role="listitem">
              <app-video-card [video]="video" />
              <button
                type="button"
                class="remove-link"
                [attr.aria-label]="'Remove ' + video.title + ' from Watch Later'"
                (click)="removeVideo(video)"
              >
                Remove from Watch Later
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .library-page {
        padding-top: var(--space-4);
        padding-bottom: var(--space-10);
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        margin-bottom: var(--space-4);
      }

      .page-head h1 {
        margin: 0;
        font-size: var(--text-headline-md);
        font-weight: 700;
      }

      .sub,
      .muted {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .head-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .btn-icon {
        font-size: 18px;
      }

      .undo-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-2) var(--space-3);
        margin-bottom: var(--space-4);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .undo-text {
        font-size: var(--text-body-sm);
        color: var(--on-surface);
      }

      .undo-actions {
        display: flex;
        align-items: center;
        gap: var(--space-1);
      }

      .undo-btn {
        padding: 4px 12px;
        font-size: var(--text-label-md);
      }

      .small-btn {
        width: var(--control-sm);
        height: var(--control-sm);
      }

      .small-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .filter-bar {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-3);
        margin-bottom: var(--space-4);
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        min-height: var(--control-md);
      }

      .filter-bar:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 20px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
        padding: var(--space-2) 0;
      }

      .search-input:focus:not(:focus-visible) {
        outline: none;
      }

      .video-grid {
        display: grid;
        gap: var(--space-6) var(--space-4);
        grid-template-columns: 1fr;
      }

      @media (min-width: 600px) {
        .video-grid {
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        }
      }

      .saved-item {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .remove-link {
        align-self: flex-start;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        padding: var(--space-0-5) 0;
      }

      .remove-link:focus-visible {
        color: var(--error);
      }

      @media (hover: hover) {
        .remove-link:hover {
          color: var(--error);
        }
      }

      .state-card {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 36px var(--space-6);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        text-align: center;
      }

      .state-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class WatchLaterComponent {
  readonly library = inject(VideoLibraryService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly searchQuery = signal<string>('');
  readonly normalizedQuery = computed(() => this.searchQuery().trim().toLowerCase());
  readonly filteredVideos = computed(() => {
    const q = this.normalizedQuery();
    const list = this.library.watchLater();
    if (!q) return list;
    return list.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.channelTitle.toLowerCase().includes(q),
    );
  });

  readonly recentlyRemoved = signal<Video | null>(null);

  playAll(): void {
    const list = this.library.watchLater();
    if (list.length === 0) return;
    this.library.clearQueue();
    for (const v of list.slice(1)) {
      this.library.addToQueue(v);
    }
    void this.router.navigate(['/watch', list[0].id]);
  }

  queueAll(): void {
    const list = this.library.watchLater();
    if (list.length === 0) return;
    for (const v of list) {
      this.library.addToQueue(v);
    }
    this.toast.show(
      `Queued ${list.length} ${list.length === 1 ? 'video' : 'videos'} from Watch Later`,
      'success',
    );
  }

  removeVideo(video: Video): void {
    this.library.removeFromWatchLater(video.id);
    this.recentlyRemoved.set(video);
    this.toast.show('Removed from Watch Later', 'info');
  }

  undoRemove(): void {
    const video = this.recentlyRemoved();
    if (!video) return;
    if (!this.library.isWatchLater(video.id)) {
      this.library.toggleWatchLater(video);
    }
    this.recentlyRemoved.set(null);
    this.toast.show('Restored to Watch Later', 'success');
  }
}

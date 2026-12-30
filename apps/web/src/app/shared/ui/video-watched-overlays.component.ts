import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PlaylistService } from '../../features/videos/services/playlist.service';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';

@Component({
  selector: 'app-video-watched-overlays',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hasAnyBadge()) {
      <div class="badge-row" [class.compact]="compact()">
        @if (showWatchStatusBadges() && watched()) {
          <span class="overlay-badge watched-badge">
            <span class="material-symbols-rounded badge-icon icon-accent" aria-hidden="true">check_circle</span>
            <span class="badge-label">Watched</span>
          </span>
        }
        @if (showWatchStatusBadges() && inProgress()) {
          <span class="overlay-badge in-progress-badge">
            <span class="material-symbols-rounded badge-icon icon-accent" aria-hidden="true">timelapse</span>
            <span class="badge-label">{{ inProgressPct() }}% · In progress</span>
          </span>
        }
        @if (showWatchLaterBadge() && isWatchLater()) {
          <span class="overlay-badge watch-later-badge">
            <span class="material-symbols-rounded badge-icon icon-watch-later" aria-hidden="true">watch_later</span>
            <span class="badge-label">Watch Later</span>
          </span>
        }
        @if (playlistLabel(); as plLabel) {
          <span class="overlay-badge playlist-badge" [attr.title]="plLabel">
            <span class="material-symbols-rounded badge-icon icon-accent" aria-hidden="true">playlist_play</span>
            <span class="badge-label playlist-label">{{ plLabel }}</span>
          </span>
        }
      </div>
    }
    @if (progressPct() > 0) {
      <div class="progress-track" aria-hidden="true">
        <div class="progress-fill" [style.width.%]="progressPct()"></div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }

      .badge-row {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-start: 8px;
        inset-inline-end: 8px;
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }

      .badge-row.compact {
        inset-inline-end: 4px;
        gap: 4px;
      }

      .overlay-badge {
        max-width: 100%;
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 7px;
        border-radius: var(--radius-xs);
        background: linear-gradient(
          135deg,
          color-mix(in srgb, var(--scrim) 46%, transparent),
          color-mix(in srgb, var(--scrim) 68%, transparent)
        );
        backdrop-filter: blur(var(--blur-sm));
        -webkit-backdrop-filter: blur(var(--blur-sm));
        border: var(--border-hairline) solid color-mix(in srgb, var(--on-scrim) 18%, transparent);
        box-shadow: var(--shadow-1);
        color: var(--on-scrim);
        font-size: var(--text-label-sm);
        font-weight: 700;
        line-height: 1.3;
        white-space: nowrap;
        overflow: hidden;
      }

      .badge-row.compact .overlay-badge {
        padding: 2px 5px;
        font-size: 9.5px;
      }

      .badge-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .playlist-label {
        max-width: 120px;
      }

      .badge-row.compact .playlist-label {
        max-width: 84px;
      }

      .badge-icon {
        font-size: 13px;
        flex-shrink: 0;
      }

      .badge-row.compact .badge-icon {
        font-size: 11px;
      }

      .icon-accent {
        color: var(--accent-text);
      }

      .icon-watch-later {
        color: var(--watch-later);
      }

      .progress-track {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 5px;
        background-color: color-mix(in srgb, var(--scrim) 40%, transparent);
      }

      .progress-fill {
        height: 100%;
        background-color: var(--accent);
      }
    `,
  ],
})
export class VideoWatchedOverlaysComponent {
  readonly videoId = input.required<string>();
  readonly showWatchStatusBadges = input(true);
  readonly showWatchLaterBadge = input(true);
  readonly compact = input(false);

  private readonly library = inject(VideoLibraryService);
  private readonly playlists = inject(PlaylistService);

  readonly watched = computed(() => this.library.isWatched(this.videoId()));
  readonly inProgress = computed(() => this.library.isInProgress(this.videoId()));
  readonly progressPct = computed(() =>
    Math.round(this.library.progressFraction(this.videoId()) * 100),
  );
  readonly inProgressPct = computed(() => Math.min(99, Math.max(1, this.progressPct())));
  readonly isWatchLater = computed(() =>
    typeof this.library.isWatchLater === 'function'
      ? this.library.isWatchLater(this.videoId())
      : false,
  );
  readonly playlistLabel = computed(() => {
    const list =
      typeof this.playlists.playlistsContaining === 'function'
        ? this.playlists.playlistsContaining(this.videoId())
        : [];
    if (list.length === 0) return '';
    return list.length > 1 ? `${list[0].title} +${list.length - 1}` : list[0].title;
  });
  readonly hasAnyBadge = computed(
    () =>
      (this.showWatchStatusBadges() && (this.watched() || this.inProgress())) ||
      (this.showWatchLaterBadge() && this.isWatchLater()) ||
      this.playlistLabel().length > 0,
  );
}

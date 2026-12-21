import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';

@Component({
  selector: 'app-video-watched-overlays',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (watched()) {
      <span class="watched-badge">
        <span class="material-symbols-rounded watched-icon" aria-hidden="true">check_circle</span>
        Watched
      </span>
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

      .watched-badge {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-start: 8px;
        max-width: calc(100% - 16px);
        display: inline-flex;
        align-items: center;
        gap: 4px;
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
        text-overflow: ellipsis;
      }

      .watched-icon {
        font-size: 13px;
        color: var(--accent);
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
  private readonly library = inject(VideoLibraryService);

  readonly watched = computed(() => this.library.isWatched(this.videoId()));
  readonly progressPct = computed(() =>
    Math.round(this.library.progressFraction(this.videoId()) * 100),
  );
}

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { VideoPlayerService } from '../services/video-player.service';
import { WatchQueueService } from '../services/watch-queue.service';

@Component({
  selector: 'app-video-mini-player',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (player.miniVideo(); as video) {
      <div class="mini-video-dock" role="region" aria-label="Mini video player">
        <div class="mini-media">
          @if (video.streamUrl) {
            <video
              class="mini-el"
              [src]="video.streamUrl"
              controls
              autoplay
              playsinline
            ></video>
          } @else {
            <iframe
              class="mini-el"
              [src]="embedUrl()"
              [title]="video.title"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
          }
        </div>
        <div class="mini-footer">
          <button
            type="button"
            class="mini-info"
            [attr.aria-label]="'Open ' + video.title + ' in full player'"
            (click)="expand(video.id)"
          >
            <span class="mini-title">{{ video.title }}</span>
            <span class="mini-sub">
              @if (queuePositionLabel(); as label) {
                {{ label }}
              } @else {
                {{ video.channelTitle }}
              }
            </span>
          </button>
          @if (hasNextInQueue()) {
            <button
              type="button"
              class="mini-btn"
              aria-label="Play next in queue"
              title="Next in queue"
              (click)="playNext()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">skip_next</span>
            </button>
          }
          <button
            type="button"
            class="mini-btn"
            aria-label="Expand player"
            title="Expand"
            (click)="expand(video.id)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">open_in_full</span>
          </button>
          <button
            type="button"
            class="mini-btn"
            aria-label="Close mini player"
            title="Close"
            (click)="player.closeMiniPlayer()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .mini-video-dock {
        position: fixed;
        right: 16px;
        bottom: 16px;
        width: 320px;
        max-width: calc(100vw - 32px);
        background-color: var(--surface-elevated);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-3);
        overflow: hidden;
        z-index: var(--z-mini-player);
      }

      @media (max-width: 599px) {
        .mini-video-dock {
          bottom: calc(var(--shell-bottom-offset, 0px) + env(safe-area-inset-bottom, 0px) + 8px);
          right: 10px;
          width: 260px;
        }
      }

      .mini-media {
        width: 100%;
        aspect-ratio: 16 / 9;
        background-color: var(--scrim);
      }

      .mini-el {
        width: 100%;
        height: 100%;
        border: 0;
        display: block;
      }

      .mini-footer {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 10px;
      }

      .mini-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        text-align: left;
        border-radius: var(--radius-xs);
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .mini-info:active {
        background-color: var(--surface-variant);
      }

      .mini-info:focus-visible,
      .mini-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .mini-title {
        font-size: var(--text-label-md);
        font-weight: 600;
        line-height: 1.3;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-sub {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        flex-shrink: 0;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          transform var(--dur-instant) var(--ease-standard);
      }

      .mini-btn:active {
        transform: scale(0.94);
        background-color: var(--surface-variant);
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .mini-info:hover {
          background-color: var(--surface-hover);
        }

        .mini-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      @media (pointer: coarse) {
        .mini-btn {
          min-width: var(--control-md);
          min-height: var(--control-md);
        }
      }

      .mini-btn .material-symbols-rounded {
        font-size: 18px;
      }
    `,
  ],
})
export class VideoMiniPlayerComponent {
  readonly player = inject(VideoPlayerService);
  readonly watchQueue = inject(WatchQueueService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);

  readonly queuePositionLabel = computed<string | null>(() => {
    const v = this.player.miniVideo();
    const items = this.watchQueue.queue();
    if (!v || items.length === 0) return null;
    const idx = items.findIndex((item) => item.id === v.id);
    if (idx < 0) return `Queue · ${items.length}`;
    return `Queue · ${idx + 1}/${items.length}`;
  });

  readonly hasNextInQueue = computed<boolean>(() => {
    const v = this.player.miniVideo();
    if (!v || !this.watchQueue.hasQueue()) return false;
    const items = this.watchQueue.queue();
    const idx = items.findIndex((item) => item.id === v.id);
    if (idx >= 0) return idx + 1 < items.length;
    return items.some((item) => item.id !== v.id);
  });

  readonly embedUrl = computed<SafeResourceUrl | null>(() => {
    const v = this.player.miniVideo();
    if (!v) return null;
    const ytId = v.id;
    const start = this.player.startSeconds();
    const url = `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0&playsinline=1${start > 0 ? `&start=${start}` : ''}`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  });

  expand(videoId: string): void {
    this.player.closeMiniPlayer();
    void this.router.navigate(['/watch', videoId]);
  }

  playNext(): void {
    const current = this.player.miniVideo();
    const next = this.watchQueue.skipNext(current?.id ?? null);
    if (!next) return;
    this.player.openMiniPlayer(next, 0);
  }
}

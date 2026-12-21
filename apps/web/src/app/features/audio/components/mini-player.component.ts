import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ToastService } from '../../../shared/ui/toast.service';
import { AudioTrack, formatDuration } from '../models/audio.model';
import { AudioPlayerService } from '../services/audio-player.service';
import { PlaybackQueueModalComponent } from './playback-queue-modal.component';
import { SleepTimerModalComponent } from './sleep-timer-modal.component';

@Component({
  selector: 'app-mini-player',
  standalone: true,
  imports: [FormsModule, PlaybackQueueModalComponent, SleepTimerModalComponent],
  template: `
    @if (player.currentTrack(); as track) {
      <div class="mini-player" (click)="player.expanded.set(true)">
        <div class="progress-line" [style.width.%]="player.progressPercent()"></div>
        <div class="mini-inner">
          @if (track.thumbnailUrl || track.coverUrl) {
            <img
              class="mini-art"
              [src]="track.thumbnailUrl || track.coverUrl"
              [alt]="track.title"
            />
          } @else {
            <span class="mini-art fallback">
              <span class="material-symbols-rounded">headphones</span>
            </span>
          }

          <div class="mini-meta">
            <span class="mini-title">{{ track.title }}</span>
            <span class="mini-sub">
              @if (player.error()) {
                <span class="mini-err">{{ player.error() }}</span>
              } @else {
                <span class="mini-time">
                  {{ formatTime(player.position()) }} / {{ formatTime(player.duration() || track.durationSeconds) }}
                </span>
                @if (track.speaker) {
                  <span> · {{ track.speaker }}</span>
                }
              }
            </span>
          </div>

          <button
            type="button"
            class="icon-btn queue-btn"
            aria-label="Open playback queue"
            (click)="$event.stopPropagation(); showQueue.set(true)"
          >
            <span class="material-symbols-rounded">queue_music</span>
            @if (player.queueCount() > 0) {
              <span class="queue-badge">{{ player.queueCount() }}</span>
            }
          </button>

          <button
            type="button"
            class="icon-btn play-btn"
            aria-label="Play or pause"
            (click)="$event.stopPropagation(); player.togglePlay()"
          >
            <span class="material-symbols-rounded filled">
              {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
            </span>
          </button>

          <button
            type="button"
            class="icon-btn dismiss-btn"
            aria-label="Dismiss player"
            (click)="$event.stopPropagation(); player.dismissMiniPlayer()"
          >
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
      </div>

      @if (player.expanded()) {
        <div class="modal-backdrop" (click)="player.expanded.set(false)">
          <div class="modal-panel full-player" (click)="$event.stopPropagation()">
            <div class="fp-head">
              <span class="fp-series">{{ track.seriesTitle }}</span>
              <button
                type="button"
                class="icon-btn"
                aria-label="Collapse player"
                (click)="player.expanded.set(false)"
              >
                <span class="material-symbols-rounded">keyboard_arrow_down</span>
              </button>
            </div>

            @if (player.error(); as err) {
              <div class="fp-error-banner" role="alert">
                <span class="material-symbols-rounded">error_outline</span>
                <span class="fp-error-text">{{ err }}</span>
                <button
                  type="button"
                  class="pill-chip retry-btn"
                  (click)="player.retry()"
                >
                  Retry
                </button>
              </div>
            }

            @if (track.thumbnailUrl || track.coverUrl) {
              <img
                class="fp-art"
                [src]="track.thumbnailUrl || track.coverUrl"
                [alt]="track.title"
              />
            }

            <div class="fp-info">
              <h2 class="font-display">{{ track.title }}</h2>
              <p class="muted">{{ track.speaker }}</p>
            </div>

            <div class="fp-seek">
              <input
                type="range"
                min="0"
                [max]="player.duration() || track.durationSeconds || 100"
                [ngModel]="player.position()"
                (ngModelChange)="player.seekTo($event)"
              />
              <div class="time-row">
                <span>{{ formatTime(player.position()) }}</span>
                <span>{{ formatTime(player.duration() || track.durationSeconds) }}</span>
              </div>
            </div>

            <div class="fp-controls">
              <button
                type="button"
                class="icon-btn"
                aria-label="Previous track"
                (click)="player.previous()"
              >
                <span class="material-symbols-rounded">skip_previous</span>
              </button>
              <button
                type="button"
                class="icon-btn skip-btn"
                aria-label="Rewind 10 seconds"
                (click)="player.seekRelative(-10)"
              >
                <span class="material-symbols-rounded">replay_10</span>
              </button>
              <button
                type="button"
                class="fp-play-btn"
                aria-label="Play or pause"
                (click)="player.togglePlay()"
              >
                <span class="material-symbols-rounded filled">
                  {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
                </span>
              </button>
              <button
                type="button"
                class="icon-btn skip-btn"
                aria-label="Forward 30 seconds"
                (click)="player.seekRelative(30)"
              >
                <span class="material-symbols-rounded">forward_30</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                aria-label="Next track"
                (click)="player.next()"
              >
                <span class="material-symbols-rounded">skip_next</span>
              </button>
            </div>

            <div class="rate-row">
              @for (r of player.playbackRates; track r) {
                <button
                  type="button"
                  class="pill-chip"
                  [class.active]="player.playbackRate() === r"
                  (click)="player.setRate(r)"
                >
                  {{ r }}x
                </button>
              }
            </div>

            <div class="fp-utility-row">
              <button
                type="button"
                class="pill-chip utility-chip"
                [class.active]="player.sleepTimerActive()"
                (click)="showSleepTimer.set(true)"
              >
                <span class="material-symbols-rounded">bedtime</span>
                @if (player.sleepTimerMode() === 'end_of_track') {
                  <span>End</span>
                } @else if (player.sleepTimerRemaining(); as rem) {
                  <span>{{ formatTime(rem) }}</span>
                } @else {
                  <span>Sleep Timer</span>
                }
              </button>

              <button
                type="button"
                class="pill-chip utility-chip"
                (click)="showQueue.set(true)"
              >
                <span class="material-symbols-rounded">queue_music</span>
                <span>Queue ({{ player.queueCount() }})</span>
              </button>

              <button
                type="button"
                class="pill-chip utility-chip"
                (click)="shareTrack(track)"
              >
                <span class="material-symbols-rounded">share</span>
                <span>{{ shareLabel() }}</span>
              </button>

              @if (track.seriesId) {
                <button
                  type="button"
                  class="pill-chip utility-chip"
                  (click)="viewSeries(track.seriesId)"
                >
                  <span class="material-symbols-rounded">library_music</span>
                  <span>View Series</span>
                </button>
              }
            </div>

            @if (track.youtubeVideoId || hasScripture(track)) {
              <div class="fp-cta-row">
                @if (track.youtubeVideoId) {
                  <button
                    type="button"
                    class="pill-chip cta-chip"
                    (click)="watchVideo(track)"
                  >
                    <span class="material-symbols-rounded filled">play_circle</span>
                    <span>Watch Video</span>
                  </button>
                }
                @if (hasScripture(track)) {
                  <button
                    type="button"
                    class="pill-chip cta-chip"
                    (click)="openBibleReader(track)"
                  >
                    <span class="material-symbols-rounded">menu_book</span>
                    <span>Read {{ scriptureRef(track) }} in Bible Reader</span>
                  </button>
                }
              </div>
            }
          </div>
        </div>
      }

      @if (showQueue()) {
        <app-playback-queue-modal (closed)="showQueue.set(false)" />
      }

      @if (showSleepTimer()) {
        <app-sleep-timer-modal (closed)="showSleepTimer.set(false)" />
      }
    }
  `,
  styles: [
    `
      .mini-player {
        position: fixed;
        left: var(--sidebar-width, 0px);
        right: 0;
        bottom: calc(var(--shell-bottom-offset, 0px) + env(safe-area-inset-bottom, 0px));
        height: 60px;
        background-color: var(--surface-elevated);
        border-top: 1px solid var(--surface-border);
        z-index: 48;
        cursor: pointer;
        display: flex;
        flex-direction: column;
      }

      .progress-line {
        height: 2px;
        background-color: var(--accent);
        transition: width 150ms linear;
      }

      .mini-inner {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 8px 0 12px;
      }

      .mini-art {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-sm);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        object-fit: cover;
        flex-shrink: 0;
      }

      .mini-art.fallback {
        display: grid;
        place-items: center;
        background-color: var(--accent-soft);
        color: var(--accent);
        border-color: transparent;
      }

      .mini-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .mini-title {
        font-size: var(--text-body-sm);
        font-weight: 600;
        line-height: 1.3;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-sub {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-time {
        font-variant-numeric: tabular-nums;
      }

      .mini-err {
        color: var(--error);
      }

      .queue-btn {
        position: relative;
      }

      .queue-badge {
        position: absolute;
        top: 2px;
        right: 2px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 10px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
      }

      .dismiss-btn .material-symbols-rounded {
        font-size: 20px;
      }

      .full-player {
        width: min(460px, 100%);
        max-height: 92vh;
        overflow-y: auto;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        align-items: center;
        text-align: center;
      }

      .fp-head {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .fp-series {
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .fp-error-banner {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        border: 1px solid color-mix(in srgb, var(--error) 40%, transparent);
        background-color: var(--error-soft);
        color: var(--error);
        font-size: 13px;
        text-align: left;
      }

      .fp-error-text {
        flex: 1;
        min-width: 0;
      }

      .retry-btn {
        flex-shrink: 0;
        font-size: 12px;
        padding: 4px 12px;
      }

      .fp-art {
        width: min(208px, 100%);
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-lg);
        background-color: var(--surface-variant);
        box-shadow: var(--shadow-2);
        object-fit: cover;
      }

      .fp-info h2 {
        margin: 0 0 4px;
        font-size: 18px;
      }

      .muted {
        margin: 0;
        color: var(--on-surface-muted);
      }

      .fp-seek {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .fp-seek input {
        width: 100%;
      }

      .time-row {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .fp-controls {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .skip-btn .material-symbols-rounded {
        font-size: 26px;
      }

      .fp-play-btn {
        width: 56px;
        height: 56px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        display: grid;
        place-items: center;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .fp-play-btn:hover {
        background-color: var(--accent-hover);
      }

      .fp-play-btn:focus-visible,
      .utility-chip:focus-visible,
      .cta-chip:focus-visible,
      .rate-row .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .rate-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
      }

      .fp-utility-row,
      .fp-cta-row {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .utility-chip,
      .cta-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
      }

      .utility-chip .material-symbols-rounded,
      .cta-chip .material-symbols-rounded {
        font-size: 16px;
      }

      .cta-chip {
        border-color: var(--accent);
        color: var(--accent);
      }
    `,
  ],
})
export class MiniPlayerComponent {
  readonly player = inject(AudioPlayerService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly showQueue = signal(false);
  readonly showSleepTimer = signal(false);
  readonly shareLabel = signal('Share');
  formatTime = formatDuration;

  hasScripture(track: AudioTrack): boolean {
    return Boolean(track.scriptureBook && track.scriptureChapter);
  }

  scriptureRef(track: AudioTrack): string {
    const base = `${track.scriptureBook} ${track.scriptureChapter}`;
    return track.scriptureVerse ? `${base}:${track.scriptureVerse}` : base;
  }

  viewSeries(seriesId: string): void {
    this.player.expanded.set(false);
    void this.router.navigate(['/audio/series', seriesId]);
  }

  watchVideo(track: AudioTrack): void {
    if (!track.youtubeVideoId) return;
    const start = Math.floor(this.player.position());
    this.player.pause();
    this.player.expanded.set(false);
    this.toast.show(
      start > 0
        ? `Switched to video at ${this.formatTime(start)}`
        : 'Switched to video',
      'info',
    );
    void this.router.navigate(['/watch', track.youtubeVideoId], {
      queryParams: start > 0 ? { t: start } : undefined,
    });
  }

  openBibleReader(track: AudioTrack): void {
    if (!this.hasScripture(track)) return;
    this.player.expanded.set(false);
    void this.router.navigate(['/bible'], {
      queryParams: {
        book: track.scriptureBook,
        chapter: track.scriptureChapter,
        ...(track.scriptureVerse ? { verse: track.scriptureVerse } : {}),
      },
    });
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
        this.shareLabel.set('Copied');
        setTimeout(() => this.shareLabel.set('Share'), 2000);
      }
    } catch {
      // ignore user cancel or clipboard denial
    }
  }
}

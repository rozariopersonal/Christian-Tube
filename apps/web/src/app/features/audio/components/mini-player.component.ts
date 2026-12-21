import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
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
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (player.currentTrack(); as track) {
      <div class="mini-player" role="region" aria-label="Audio mini player">
        <div class="progress-track" aria-hidden="true">
          <div class="progress-line" [style.width.%]="player.progressPercent()"></div>
        </div>
        <div class="mini-inner">
          <button
            type="button"
            class="mini-open-btn"
            [attr.aria-label]="'Expand player: ' + track.title"
            (click)="player.expanded.set(true)"
          >
            @if (track.thumbnailUrl || track.coverUrl) {
              <img
                class="mini-art"
                [src]="track.thumbnailUrl || track.coverUrl"
                [alt]="track.title"
              />
            } @else {
              <span class="mini-art fallback" aria-hidden="true">
                <span class="material-symbols-rounded">headphones</span>
              </span>
            }

            <span class="mini-meta">
              <span class="mini-title">{{ track.title }}</span>
              <span class="mini-sub">
                @if (player.error()) {
                  <span class="mini-err">{{ player.error() }}</span>
                } @else {
                  @if (track.seriesTitle) {
                    <span class="mini-series">{{ track.seriesTitle }}</span>
                    <span> · </span>
                  }
                  <span class="mini-time">
                    {{ formatTime(player.position()) }} / {{ formatTime(player.duration() || track.durationSeconds) }}
                  </span>
                  @if (track.speaker) {
                    <span> · {{ track.speaker }}</span>
                  }
                }
              </span>
            </span>
          </button>

          <button
            type="button"
            class="icon-btn queue-btn"
            [attr.aria-label]="'Open playback queue (' + player.queueCount() + ')'"
            (click)="showQueue.set(true)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
            @if (player.queueCount() > 0) {
              <span class="queue-badge" aria-hidden="true">{{ player.queueCount() }}</span>
            }
          </button>

          <button
            type="button"
            class="icon-btn play-btn"
            [attr.aria-label]="player.isLoading() ? 'Loading audio' : (player.isPlaying() ? 'Pause' : 'Play')"
            [attr.aria-pressed]="player.isPlaying()"
            [attr.aria-busy]="player.isLoading() || null"
            [disabled]="player.isLoading()"
            (click)="player.togglePlay()"
          >
            @if (player.isLoading()) {
              <span class="btn-spinner mini-spinner" aria-hidden="true"></span>
            } @else {
              <span class="material-symbols-rounded filled" aria-hidden="true">
                {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
              </span>
            }
          </button>

          <button
            type="button"
            class="icon-btn dismiss-btn"
            aria-label="Dismiss player"
            (click)="player.dismissMiniPlayer()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      </div>

      @if (player.expanded()) {
        <div class="modal-backdrop" (click)="player.expanded.set(false)">
          <div
            class="modal-panel full-player"
            role="dialog"
            aria-modal="true"
            [attr.aria-label]="'Now playing: ' + track.title"
            (click)="$event.stopPropagation()"
          >
            <div class="fp-head">
              <span class="fp-series">{{ track.seriesTitle }}</span>
              <button
                type="button"
                class="icon-btn"
                aria-label="Collapse player"
                (click)="player.expanded.set(false)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">keyboard_arrow_down</span>
              </button>
            </div>

            @if (player.error(); as err) {
              <div class="fp-error-banner" role="alert">
                <span class="material-symbols-rounded" aria-hidden="true">error_outline</span>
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
                aria-label="Seek position"
                [attr.aria-valuetext]="formatTime(player.position()) + ' of ' + formatTime(player.duration() || track.durationSeconds)"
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
                [disabled]="!canGoPrevious()"
                (click)="player.previous()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">skip_previous</span>
              </button>
              <button
                type="button"
                class="icon-btn skip-btn"
                aria-label="Rewind 10 seconds"
                (click)="player.seekRelative(-10)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">replay_10</span>
              </button>
              <button
                type="button"
                class="fp-play-btn"
                [attr.aria-label]="player.isLoading() ? 'Loading audio' : (player.isPlaying() ? 'Pause' : 'Play')"
                [attr.aria-pressed]="player.isPlaying()"
                [attr.aria-busy]="player.isLoading() || null"
                [disabled]="player.isLoading()"
                (click)="player.togglePlay()"
              >
                @if (player.isLoading()) {
                  <span class="btn-spinner fp-spinner" aria-hidden="true"></span>
                } @else {
                  <span class="material-symbols-rounded filled" aria-hidden="true">
                    {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
                  </span>
                }
              </button>
              <button
                type="button"
                class="icon-btn skip-btn"
                aria-label="Forward 30 seconds"
                (click)="player.seekRelative(30)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">forward_30</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                aria-label="Next track"
                [disabled]="!canGoNext()"
                (click)="player.next()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">skip_next</span>
              </button>
            </div>

            <div class="rate-row" role="group" aria-label="Playback speed">
              @for (r of player.playbackRates; track r) {
                <button
                  type="button"
                  class="pill-chip"
                  [class.active]="player.playbackRate() === r"
                  [attr.aria-pressed]="player.playbackRate() === r"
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
                [attr.aria-pressed]="player.sleepTimerActive()"
                (click)="showSleepTimer.set(true)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">bedtime</span>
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
                <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
                <span>Queue ({{ player.queueCount() }})</span>
              </button>

              <button
                type="button"
                class="pill-chip utility-chip"
                (click)="shareTrack(track)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">share</span>
                <span>{{ shareLabel() }}</span>
              </button>

              @if (track.seriesId) {
                <button
                  type="button"
                  class="pill-chip utility-chip"
                  (click)="viewSeries(track.seriesId)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">library_music</span>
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
                    <span class="material-symbols-rounded filled" aria-hidden="true">play_circle</span>
                    <span>Watch Video</span>
                  </button>
                }
                @if (hasScripture(track)) {
                  <button
                    type="button"
                    class="pill-chip cta-chip"
                    (click)="openBibleReader(track)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">menu_book</span>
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
        border-top: var(--border-hairline) solid var(--surface-border);
        z-index: var(--z-mini-player);
        display: flex;
        flex-direction: column;
      }

      .progress-track {
        width: 100%;
        height: 2px;
        background-color: var(--surface-border);
      }

      .progress-line {
        height: 100%;
        background-color: var(--accent);
        transition: width var(--dur-fast) linear;
      }

      .mini-inner {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-2) 0 var(--space-3);
      }

      .mini-open-btn {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0;
        border: none;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
        border-radius: var(--radius-sm);
        transition: background-color var(--dur-fast) var(--ease-standard);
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
        color: var(--accent-text);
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
        padding: 0 var(--space-1);
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 10px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
      }

      .dismiss-btn .material-symbols-rounded {
        font-size: var(--icon-md);
      }

      .full-player {
        width: min(460px, 100%);
        max-height: 92vh;
        overflow-y: auto;
        padding: var(--space-5);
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
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .fp-error-banner {
        width: 100%;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 10px var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid color-mix(in srgb, var(--error) 40%, transparent);
        background-color: var(--error-soft);
        color: var(--error);
        font-size: var(--text-body-sm);
        text-align: left;
      }

      .fp-error-text {
        flex: 1;
        min-width: 0;
      }

      .retry-btn {
        flex-shrink: 0;
        font-size: var(--text-label-md);
        padding: var(--space-1) var(--space-3);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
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
        margin: 0 0 var(--space-1);
        font-size: var(--text-title-lg);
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
        accent-color: var(--accent);
      }

      .time-row {
        display: flex;
        justify-content: space-between;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .fp-controls {
        display: flex;
        align-items: center;
        gap: var(--space-3);
      }

      .fp-controls .icon-btn:disabled,
      .play-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .btn-spinner {
        display: inline-block;
        border-radius: var(--radius-pill);
        border: 2px solid transparent;
        animation: ca-spin 0.8s linear infinite;
      }

      .mini-spinner {
        width: 18px;
        height: 18px;
        border-color: color-mix(in srgb, var(--on-surface) 25%, transparent);
        border-top-color: var(--on-surface);
      }

      .fp-spinner {
        width: 24px;
        height: 24px;
        border-color: color-mix(in srgb, var(--on-accent) 30%, transparent);
        border-top-color: var(--on-accent);
      }

      @keyframes ca-spin {
        to {
          transform: rotate(360deg);
        }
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
        cursor: pointer;
        border: none;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .fp-play-btn:active {
        background-color: var(--accent-pressed);
        transform: scale(0.96);
      }

      .fp-play-btn:disabled,
      .utility-chip:disabled,
      .cta-chip:disabled,
      .retry-btn:disabled,
      .rate-row .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .mini-open-btn:active {
        background-color: var(--surface-variant);
      }

      .utility-chip:active,
      .cta-chip:active,
      .retry-btn:active,
      .rate-row .pill-chip:active {
        background-color: var(--surface-hover);
      }

      .mini-open-btn:focus-visible,
      .fp-play-btn:focus-visible,
      .utility-chip:focus-visible,
      .cta-chip:focus-visible,
      .retry-btn:focus-visible,
      .rate-row .pill-chip:focus-visible,
      .fp-seek input:focus-visible,
      .icon-btn:focus-visible {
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
        gap: var(--space-2);
      }

      .utility-chip,
      .cta-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: var(--text-label-md);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .utility-chip .material-symbols-rounded,
      .cta-chip .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      .cta-chip {
        border-color: color-mix(in srgb, var(--accent) 50%, transparent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .mini-open-btn:hover {
          background-color: var(--surface-hover);
        }

        .fp-play-btn:hover {
          background-color: var(--accent-hover);
        }

        .utility-chip:hover,
        .retry-btn:hover,
        .rate-row .pill-chip:hover {
          background-color: var(--surface-hover);
        }

        .cta-chip:hover {
          background-color: var(--accent-soft);
        }
      }

      @media (pointer: coarse) {
        .utility-chip,
        .cta-chip,
        .retry-btn,
        .rate-row .pill-chip {
          min-height: var(--control-md);
        }

        .mini-inner .icon-btn {
          min-width: 44px;
          min-height: 44px;
        }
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

  readonly currentQueueIndex = computed(() => {
    const cur = this.player.currentTrack();
    if (!cur) return -1;
    return this.player.queue().findIndex((t) => t.id === cur.id);
  });

  readonly canGoPrevious = computed(() => this.currentQueueIndex() > 0);

  readonly canGoNext = computed(() => {
    const idx = this.currentQueueIndex();
    return idx >= 0 && idx + 1 < this.player.queue().length;
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showQueue() || this.showSleepTimer()) return;
    if (this.player.expanded()) {
      this.player.expanded.set(false);
    }
  }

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

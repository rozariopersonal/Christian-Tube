import { ChangeDetectionStrategy, Component, HostListener, inject, output } from '@angular/core';
import { AudioTrack, formatDuration } from '../models/audio.model';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-playback-queue-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-backdrop" (click)="closed.emit()">
      <div
        class="modal-panel queue-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Playback Queue"
        (click)="$event.stopPropagation()"
      >
        <div class="queue-head">
          <div class="queue-title-wrap">
            <h2 class="font-display">
              Playback Queue ({{ player.queue().length }} {{ player.queue().length === 1 ? 'Track' : 'Tracks' }})
            </h2>
          </div>
          <div class="queue-head-actions">
            @if (player.queue().length > 0) {
              <button
                type="button"
                class="pill-chip clear-btn"
                (click)="player.clearQueue()"
              >
                Clear
              </button>
            }
            <button
              type="button"
              class="icon-btn"
              aria-label="Close queue"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          </div>
        </div>

        @if (player.queue().length === 0) {
          <div class="queue-empty">
            <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
            <p>Your queue is empty.</p>
            <p class="queue-empty-hint">
              Open any series and use Play Next or Add to Queue on a track to build your listening queue.
            </p>
          </div>
        } @else {
          <ul class="queue-list">
            @for (track of player.queue(); track track.id; let i = $index) {
              <li
                class="queue-item"
                [class.active]="player.currentTrack()?.id === track.id"
              >
                <button
                  type="button"
                  class="queue-item-main"
                  [attr.aria-current]="player.currentTrack()?.id === track.id ? 'true' : null"
                  [attr.aria-label]="(player.currentTrack()?.id === track.id ? 'Now playing: ' : 'Play ') + track.title"
                  (click)="onSelectTrack(track)"
                >
                  @if (track.thumbnailUrl || track.coverUrl; as thumb) {
                    <img
                      class="queue-thumb"
                      [src]="thumb"
                      [alt]="track.title"
                      loading="lazy"
                    />
                  } @else {
                    <span class="queue-num">{{ i + 1 }}</span>
                  }
                  <div class="queue-meta">
                    <span class="queue-track-title">{{ track.title }}</span>
                    <span class="queue-track-sub">
                      {{ track.speaker }}
                      @if (track.durationSeconds > 0) {
                        · {{ formatTime(track.durationSeconds) }}
                      }
                    </span>
                  </div>
                  @if (player.currentTrack()?.id === track.id) {
                    <span class="material-symbols-rounded filled now-icon" aria-hidden="true">
                      {{ player.isPlaying() ? 'equalizer' : 'pause' }}
                    </span>
                  }
                </button>

                <div class="queue-item-actions">
                  <button
                    type="button"
                    class="icon-btn action-sm"
                    [attr.aria-label]="'Move ' + track.title + ' up'"
                    [disabled]="i === 0"
                    (click)="player.reorderQueue(i, i - 1)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-sm"
                    [attr.aria-label]="'Move ' + track.title + ' down'"
                    [disabled]="i === player.queue().length - 1"
                    (click)="player.reorderQueue(i, i + 1)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">arrow_downward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-sm remove-btn"
                    [attr.aria-label]="'Remove ' + track.title + ' from queue'"
                    (click)="player.removeFromQueue(track.id)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">close</span>
                  </button>
                </div>
              </li>
            }
          </ul>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .queue-panel {
        width: min(520px, 100%);
        max-height: 80vh;
        display: flex;
        flex-direction: column;
        padding: var(--space-4);
        gap: var(--space-3);
        background-color: var(--surface-elevated);
      }

      .queue-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .queue-title-wrap {
        display: flex;
        align-items: baseline;
        gap: var(--space-2);
      }

      .queue-title-wrap h2 {
        margin: 0;
        font-size: var(--text-title-lg);
      }

      .queue-count {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .queue-head-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .clear-btn {
        font-size: var(--text-label-md);
        padding: var(--space-1) var(--space-3);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .queue-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding: 36px var(--space-4);
        color: var(--on-surface-muted);
      }

      .queue-empty .material-symbols-rounded {
        font-size: 36px;
      }

      .queue-empty p {
        margin: 0;
        font-size: var(--text-body-md);
      }

      .queue-empty-hint {
        max-width: 300px;
        text-align: center;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .queue-list {
        list-style: none;
        margin: 0;
        padding: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .queue-item {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px var(--space-2);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .queue-item.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .queue-item-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        background: transparent;
        border: none;
        border-radius: var(--radius-sm);
        padding: var(--space-1);
        text-align: left;
        color: inherit;
        cursor: pointer;
      }

      .queue-item-main:active {
        background-color: var(--surface-variant);
      }

      .queue-thumb {
        width: 38px;
        height: 38px;
        border-radius: var(--radius-sm);
        object-fit: cover;
        flex-shrink: 0;
      }

      .queue-num {
        width: 24px;
        text-align: center;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .queue-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .queue-track-title {
        font-size: var(--text-body-sm);
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .queue-item.active .queue-track-title {
        color: var(--accent-text);
      }

      .queue-track-sub {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .now-icon {
        color: var(--accent-text);
        font-size: var(--icon-md);
        flex-shrink: 0;
      }

      .queue-item-actions {
        display: flex;
        align-items: center;
        gap: var(--space-0-5);
        flex-shrink: 0;
      }

      .action-sm {
        width: 30px;
        height: 30px;
      }

      .action-sm .material-symbols-rounded {
        font-size: 18px;
      }

      .action-sm:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: default;
      }

      .action-sm:not(:disabled):active,
      .clear-btn:active {
        background-color: var(--surface-variant);
      }

      .remove-btn {
        color: var(--on-surface-muted);
      }

      .queue-item-main:focus-visible,
      .action-sm:focus-visible,
      .clear-btn:focus-visible,
      .queue-head-actions .icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .queue-item:not(.active):hover {
          background-color: var(--surface-hover);
        }

        .clear-btn:hover {
          background-color: var(--surface-hover);
        }

        .remove-btn:not(:disabled):hover {
          color: var(--error);
          background-color: var(--error-soft);
        }
      }

      @media (pointer: coarse) {
        .clear-btn {
          min-height: var(--control-md);
        }

        .action-sm {
          width: var(--control-md);
          height: var(--control-md);
        }

        .queue-item-main {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class PlaybackQueueModalComponent {
  readonly player = inject(AudioPlayerService);
  readonly closed = output<void>();
  formatTime = formatDuration;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  onSelectTrack(track: AudioTrack): void {
    this.player.playNow(track);
  }
}

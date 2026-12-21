import { Component, inject, output } from '@angular/core';
import { AudioTrack, formatDuration } from '../models/audio.model';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-playback-queue-modal',
  standalone: true,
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
            <h2 class="font-display">Up Next</h2>
            <span class="queue-count">{{ player.queue().length }} tracks</span>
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
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>
        </div>

        @if (player.queue().length === 0) {
          <div class="queue-empty">
            <span class="material-symbols-rounded">queue_music</span>
            <p>Your queue is empty.</p>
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
                    <span class="material-symbols-rounded filled now-icon">
                      {{ player.isPlaying() ? 'equalizer' : 'pause' }}
                    </span>
                  }
                </button>

                <div class="queue-item-actions">
                  <button
                    type="button"
                    class="icon-btn action-sm"
                    aria-label="Move up"
                    [disabled]="i === 0"
                    (click)="player.reorderQueue(i, i - 1)"
                  >
                    <span class="material-symbols-rounded">arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-sm"
                    aria-label="Move down"
                    [disabled]="i === player.queue().length - 1"
                    (click)="player.reorderQueue(i, i + 1)"
                  >
                    <span class="material-symbols-rounded">arrow_downward</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn action-sm remove-btn"
                    aria-label="Remove from queue"
                    (click)="player.removeFromQueue(track.id)"
                  >
                    <span class="material-symbols-rounded">close</span>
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
        padding: 16px;
        gap: 12px;
      }

      .queue-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .queue-title-wrap {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }

      .queue-title-wrap h2 {
        margin: 0;
        font-size: 18px;
      }

      .queue-count {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .queue-head-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .clear-btn {
        font-size: 12px;
        padding: 4px 12px;
      }

      .queue-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 36px 16px;
        color: var(--on-surface-muted);
      }

      .queue-empty .material-symbols-rounded {
        font-size: 36px;
      }

      .queue-empty p {
        margin: 0;
        font-size: 14px;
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
        padding: 6px 8px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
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
        padding: 4px;
        text-align: left;
        color: inherit;
        cursor: pointer;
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
        font-size: 12px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .queue-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .queue-track-title {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .queue-track-sub {
        font-size: 11px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .now-icon {
        color: var(--accent);
        font-size: 18px;
        flex-shrink: 0;
      }

      .queue-item-actions {
        display: flex;
        align-items: center;
        gap: 2px;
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
        opacity: 0.35;
        cursor: default;
      }
    `,
  ],
})
export class PlaybackQueueModalComponent {
  readonly player = inject(AudioPlayerService);
  readonly closed = output<void>();
  formatTime = formatDuration;

  onSelectTrack(track: AudioTrack): void {
    this.player.playNow(track);
  }
}

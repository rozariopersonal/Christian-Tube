import { ChangeDetectionStrategy, Component, HostListener, inject, output } from '@angular/core';
import { formatDuration } from '../models/audio.model';
import { AudioPlayerService, SleepTimerOption } from '../services/audio-player.service';

@Component({
  selector: 'app-sleep-timer-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-backdrop" (click)="closed.emit()">
      <div
        class="modal-panel sleep-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Sleep Timer"
        (click)="$event.stopPropagation()"
      >
        <div class="sleep-head">
          <h2 class="font-display">Sleep Timer</h2>
          <button
            type="button"
            class="icon-btn"
            aria-label="Close sleep timer"
            (click)="closed.emit()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>

        @if (player.sleepTimerActive()) {
          <div class="sleep-status" role="status" aria-live="polite">
            <span class="material-symbols-rounded" aria-hidden="true">bedtime</span>
            @if (player.sleepTimerMode() === 'end_of_track') {
              <span>Stops at end of current track</span>
            } @else if (player.sleepTimerRemaining(); as rem) {
              <span>Stopping in {{ formatTime(rem) }}</span>
            }
          </div>
        }

        <div class="sleep-options">
          @for (preset of presets; track preset.label) {
            <button
              type="button"
              class="sleep-opt"
              [class.active]="player.sleepTimerMode() === preset.value"
              [attr.aria-pressed]="player.sleepTimerMode() === preset.value"
              (click)="select(preset.value)"
            >
              <span>{{ preset.label }}</span>
              @if (player.sleepTimerMode() === preset.value) {
                <span class="material-symbols-rounded" aria-hidden="true">check</span>
              }
            </button>
          }

          @if (player.sleepTimerActive()) {
            <button
              type="button"
              class="sleep-opt turn-off"
              (click)="select(null)"
            >
              <span>Turn off timer</span>
              <span class="material-symbols-rounded" aria-hidden="true">timer_off</span>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .sleep-panel {
        width: min(360px, 100%);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .sleep-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .sleep-head h2 {
        margin: 0;
        font-size: var(--text-title-lg);
      }

      .sleep-status {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 10px var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-body-sm);
        font-weight: 600;
      }

      .sleep-options {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .sleep-opt {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: var(--space-3) 14px;
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface);
        font-size: var(--text-body-md);
        cursor: pointer;
        text-align: left;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .sleep-opt.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 600;
      }

      .sleep-opt.turn-off {
        color: var(--on-surface-muted);
      }

      .sleep-opt:not(.active):active {
        background-color: var(--surface-variant);
      }

      .sleep-opt:focus-visible,
      .sleep-head .icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .sleep-opt:not(.active):hover {
          background-color: var(--surface-hover);
        }
      }

      @media (pointer: coarse) {
        .sleep-opt {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class SleepTimerModalComponent {
  readonly player = inject(AudioPlayerService);
  readonly closed = output<void>();
  formatTime = formatDuration;

  readonly presets: readonly { label: string; value: SleepTimerOption }[] = [
    { label: '5 minutes', value: 5 },
    { label: '15 minutes', value: 15 },
    { label: '30 minutes', value: 30 },
    { label: '45 minutes', value: 45 },
    { label: '60 minutes', value: 60 },
    { label: 'End of track', value: 'end_of_track' },
  ];

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  select(option: SleepTimerOption): void {
    this.player.setSleepTimer(option);
    this.closed.emit();
  }
}

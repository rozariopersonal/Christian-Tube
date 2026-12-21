import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  MomentPlaybackContext,
  clampMomentIndex,
  getActiveMoment,
} from '../models/moment-playback-context.model';
import { formatMomentTime } from '../services/moment-ranker';
import { SermonMoment } from '../services/sermon-rag.service';

@Component({
  selector: 'app-moment-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (activeMoment(); as moment) {
      <section class="moment-banner" aria-label="Sermon moment context">
        <div class="accent-stripe" aria-hidden="true"></div>
        <div class="banner-body">
          <div class="banner-head">
            <div class="banner-pills">
              @if (totalCount() > 1) {
                <span class="index-pill">{{ displayIndex() }} / {{ totalCount() }}</span>
              }
              <span class="time-pill">{{ formattedTime() }}</span>
            </div>
            @if (queryText()) {
              <span class="query-label" [title]="queryText()">“{{ queryText() }}”</span>
            }
            <button
              type="button"
              class="dismiss-btn"
              aria-label="Dismiss moment banner"
              title="Dismiss"
              (click)="dismiss.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          </div>

          @if (moment.text) {
            <p class="moment-quote">“{{ moment.text }}”</p>
          }

          <div class="transport-row" role="group" aria-label="Moment playback navigation">
            @if (totalCount() > 1) {
              <button
                type="button"
                class="transport-btn"
                [disabled]="!hasPrevious()"
                (click)="previous.emit()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">skip_previous</span>
                <span>Prev</span>
              </button>
            }

            <button
              type="button"
              class="transport-btn emphasize"
              (click)="replay.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">replay</span>
              <span>Replay {{ formattedTime() }}</span>
            </button>

            @if (totalCount() > 1) {
              <button
                type="button"
                class="transport-btn"
                [disabled]="!hasNext()"
                (click)="next.emit()"
              >
                <span>Next</span>
                <span class="material-symbols-rounded" aria-hidden="true">skip_next</span>
              </button>
            }
          </div>

          <div class="moment-actions-row" role="group" aria-label="Moment actions">
            <button
              type="button"
              class="moment-action-btn"
              (click)="copyLink.emit(moment)"
            >
              <span class="material-symbols-rounded" aria-hidden="true">link</span>
              <span>Copy link</span>
            </button>
            <button
              type="button"
              class="moment-action-btn"
              (click)="share.emit(moment)"
            >
              <span class="material-symbols-rounded" aria-hidden="true">share</span>
              <span>Share</span>
            </button>
            <button
              type="button"
              class="moment-action-btn"
              (click)="saveNote.emit(moment)"
            >
              <span class="material-symbols-rounded" aria-hidden="true">sticky_note_2</span>
              <span>Save note</span>
            </button>
          </div>
        </div>
      </section>
    }
  `,
  styles: [
    `
      .moment-banner {
        display: flex;
        align-items: stretch;
        margin-top: var(--space-3);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        overflow: hidden;
      }

      .accent-stripe {
        width: var(--border-accent-bar);
        flex-shrink: 0;
        background-color: var(--accent);
      }

      .banner-body {
        flex: 1;
        min-width: 0;
        padding: var(--space-3);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .banner-head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
      }

      .banner-pills {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .index-pill,
      .time-pill {
        padding: 3px var(--space-2);
        border-radius: var(--radius-sm);
        font-size: var(--text-label-md);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .index-pill {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 600;
      }

      .time-pill {
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-weight: 500;
      }

      .query-label {
        flex: 1;
        min-width: 0;
        text-align: right;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dismiss-btn {
        width: 32px;
        height: 32px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        border: none;
        background: transparent;
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .dismiss-btn:active {
        background-color: var(--surface-variant);
        color: var(--on-surface);
      }

      .dismiss-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .dismiss-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .moment-quote {
        margin: 0;
        font-size: var(--text-body-md);
        line-height: 1.45;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .transport-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .transport-btn {
        flex: 1;
        min-width: 0;
        min-height: 36px;
        padding: 0 10px;
        border: none;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          filter var(--dur-fast) var(--ease-standard);
      }

      .transport-btn.emphasize {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 600;
      }

      .transport-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .transport-btn:not(:disabled):active {
        filter: brightness(0.92);
      }

      .transport-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .transport-btn .material-symbols-rounded {
        font-size: 18px;
        flex-shrink: 0;
      }

      .moment-actions-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        padding-top: var(--space-1);
        border-top: var(--border-hairline) solid var(--surface-border);
      }

      .moment-action-btn {
        min-height: var(--control-sm);
        padding: 0 10px;
        border: none;
        background: transparent;
        border-radius: var(--radius-sm);
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .moment-action-btn:active {
        background-color: var(--surface-variant);
        color: var(--on-surface);
      }

      .moment-action-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .moment-action-btn .material-symbols-rounded {
        font-size: var(--icon-sm);
        flex-shrink: 0;
      }

      @media (hover: hover) {
        .dismiss-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }

        .transport-btn:not(:disabled):hover {
          filter: brightness(0.96);
        }

        .moment-action-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      @media (pointer: coarse) {
        .dismiss-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .transport-btn,
        .moment-action-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class MomentBannerComponent {
  readonly momentContext = input.required<MomentPlaybackContext>();

  readonly previous = output<void>();
  readonly replay = output<void>();
  readonly next = output<void>();
  readonly dismiss = output<void>();
  readonly copyLink = output<SermonMoment>();
  readonly share = output<SermonMoment>();
  readonly saveNote = output<SermonMoment>();

  readonly activeMoment = computed(() => getActiveMoment(this.momentContext()));
  readonly totalCount = computed(() => this.momentContext().moments.length);
  readonly clampedIndex = computed(() =>
    clampMomentIndex(this.momentContext(), this.momentContext().index),
  );
  readonly displayIndex = computed(() => this.clampedIndex() + 1);
  readonly hasPrevious = computed(() => this.clampedIndex() > 0);
  readonly hasNext = computed(() => this.clampedIndex() < this.totalCount() - 1);
  readonly queryText = computed(() => this.momentContext().query.trim());
  readonly formattedTime = computed(() =>
    formatMomentTime(this.activeMoment()?.startSeconds ?? 0),
  );
}

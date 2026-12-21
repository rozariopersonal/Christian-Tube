import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  MomentPlaybackContext,
  clampMomentIndex,
} from '../models/moment-playback-context.model';
import { formatMomentTime } from '../services/moment-ranker';

@Component({
  selector: 'app-moment-list-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (momentContext().moments.length > 1) {
      <section class="moment-list-section" aria-label="More sermon moments">
        <div class="list-head">
          <h2 class="list-title">More moments</h2>
          <span class="list-count">{{ countLabel() }}</span>
        </div>

        <div class="list-rows">
          @for (moment of momentContext().moments; track moment.id; let i = $index) {
            <button
              type="button"
              class="moment-row"
              [class.active]="i === activeIndex()"
              [attr.aria-current]="i === activeIndex() ? 'true' : null"
              (click)="selectIndex.emit(i)"
            >
              <span class="ts-badge" [class.active]="i === activeIndex()">
                @if (i === activeIndex()) {
                  <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                }
                <span>{{ formatTime(moment.startSeconds) }}</span>
              </span>
              <span class="row-text">
                <span class="row-title">{{ moment.title }}</span>
                @if (moment.text) {
                  <span class="row-quote">{{ moment.text }}</span>
                }
              </span>
            </button>
          }
        </div>
      </section>
    }
  `,
  styles: [
    `
      .moment-list-section {
        margin-top: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .list-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }

      .list-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--on-surface);
      }

      .list-count {
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .list-rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .moment-row {
        width: 100%;
        padding: 10px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        display: flex;
        align-items: flex-start;
        gap: 10px;
        text-align: left;
      }

      .moment-row:hover {
        background-color: var(--surface-variant);
      }

      .moment-row.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .ts-badge {
        flex-shrink: 0;
        margin-top: 2px;
        padding: 3px 8px;
        border-radius: 6px;
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      .ts-badge.active {
        background-color: var(--accent);
        color: var(--on-accent);
      }

      .ts-badge .material-symbols-rounded {
        font-size: 14px;
      }

      .row-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .row-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .moment-row.active .row-title {
        color: var(--accent);
      }

      .row-quote {
        font-size: 12px;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
    `,
  ],
})
export class MomentListSectionComponent {
  readonly momentContext = input.required<MomentPlaybackContext>();
  readonly selectIndex = output<number>();

  readonly activeIndex = computed(() =>
    clampMomentIndex(this.momentContext(), this.momentContext().index),
  );

  readonly countLabel = computed(() => {
    const count = this.momentContext().moments.length;
    return count === 1 ? '1 result' : `${count} results`;
  });

  formatTime(seconds: number): string {
    return formatMomentTime(seconds);
  }
}

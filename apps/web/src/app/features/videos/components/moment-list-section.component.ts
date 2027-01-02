import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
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
      <section class="moment-list-section" [class.collapsed]="!expanded()" aria-label="More sermon moments">
        <button
          type="button"
          class="list-head"
          [attr.aria-expanded]="expanded()"
          (click)="toggleExpanded()"
        >
          <span class="list-head-left">
            <span class="list-title">More moments · {{ activeIndex() + 1 }} / {{ momentContext().moments.length }}</span>
            @if (nextMomentSummary(); as nextLabel) {
              <span class="list-sub">Next: {{ nextLabel }}</span>
            }
          </span>
          <span class="material-symbols-rounded list-chevron" aria-hidden="true">
            {{ expanded() ? 'expand_more' : 'chevron_right' }}
          </span>
        </button>

        @if (expanded()) {
          <div class="list-rows">
            @for (moment of momentContext().moments; track moment.id; let i = $index) {
              <button
                type="button"
                class="moment-row"
                [class.active]="i === activeIndex()"
                [attr.aria-current]="i === activeIndex() ? 'true' : null"
                (click)="selectIndex.emit(i)"
              >
                <span class="row-top">
                  <span class="ts-badge" [class.active]="i === activeIndex()">
                    @if (i === activeIndex()) {
                      <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                    }
                    <span>{{ formatTime(moment.startSeconds) }}</span>
                  </span>
                  <span class="row-text">
                    <span class="row-title">{{ moment.title }}</span>
                    @if (moment.speaker) {
                      <span class="row-speaker">{{ moment.speaker }}</span>
                    }
                  </span>
                </span>
                @if (moment.text) {
                  <span class="row-quote">“{{ moment.text }}”</span>
                }
              </button>
            }
          </div>
        }
      </section>
    }
  `,
  styles: [
    `
      .moment-list-section {
        margin-top: 10px;
        border-radius: 14px;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        overflow: hidden;
        display: flex;
        flex-direction: column;
      }

      .list-head {
        width: 100%;
        padding: 11px 12px;
        border: none;
        background-color: var(--surface);
        color: var(--on-surface);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        text-align: left;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .list-head:hover {
          background-color: var(--surface-variant);
        }
      }

      .list-head:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .list-head-left {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .list-title {
        margin: 0;
        font-size: 14px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .list-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .list-chevron {
        width: 28px;
        height: 28px;
        border-radius: 999px;
        background-color: var(--surface-variant);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        font-size: 20px;
        flex-shrink: 0;
      }

      .list-rows {
        padding: 0 8px 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .moment-row {
        width: 100%;
        padding: 10px 12px;
        border-radius: 10px;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        text-align: left;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .row-top {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .moment-row:not(.active):active {
        background-color: var(--surface-variant);
        border-color: var(--surface-border-strong);
      }

      .moment-row.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .moment-row:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .moment-row:not(.active):hover {
          background-color: var(--surface-variant);
        }
      }

      .ts-badge {
        flex-shrink: 0;
        margin-top: 2px;
        padding: 3px var(--space-2);
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      .ts-badge.active {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }

      .ts-badge .material-symbols-rounded {
        font-size: var(--icon-xs);
      }

      .row-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .row-title {
        font-size: 14px;
        font-weight: 600;
        line-height: 1.3;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .row-speaker {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .row-quote {
        font-size: 12px;
        line-height: 1.4;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .moment-row.active .row-title {
        color: var(--accent-text);
      }
    `,
  ],
})
export class MomentListSectionComponent {
  readonly momentContext = input.required<MomentPlaybackContext>();
  readonly selectIndex = output<number>();
  readonly expanded = signal(true);

  readonly activeIndex = computed(() =>
    clampMomentIndex(this.momentContext(), this.momentContext().index),
  );

  readonly nextMomentSummary = computed(() => {
    const moments = this.momentContext().moments;
    const nextIdx = this.activeIndex() + 1;
    if (nextIdx >= moments.length) return null;
    const next = moments[nextIdx];
    return `${next.title} · ${this.formatTime(next.startSeconds)}`;
  });

  toggleExpanded(): void {
    this.expanded.update((v) => !v);
  }

  formatTime(seconds: number): string {
    return formatMomentTime(seconds);
  }
}

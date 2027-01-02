import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-book-reader-nav',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="reader-bottom-bar" aria-label="Chapter navigation">
      <div
        class="progress-track"
        role="progressbar"
        aria-label="Book reading progress"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-valuenow]="progressPercent()"
      >
        <div class="progress-fill" [style.width.%]="progressPercent()"></div>
      </div>
      <div class="nav-inner max-width-box">
        <button
          type="button"
          class="icon-btn action-target"
          aria-label="Previous chapter"
          [disabled]="chapterIndex() <= 1"
          (click)="previous.emit()"
        >
          <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
        </button>

        <button
          type="button"
          class="center-meta"
          [attr.aria-label]="'Open table of contents, chapter ' + chapterIndex() + ' of ' + totalChapters()"
          (click)="openToc.emit()"
        >
          @if (chapterTitle()) {
            <span class="ch-title">{{ chapterTitle() }}</span>
          }
          <span class="ch-sub">
            Ch. {{ chapterIndex() }} of {{ totalChapters() }} · {{ progressPercent() }}%
            @if (readingMinutes() > 0) {
              · ~{{ readingMinutes() }} min left
            }
          </span>
        </button>

        <button
          type="button"
          class="icon-btn action-target"
          aria-label="Next chapter"
          [disabled]="chapterIndex() >= totalChapters()"
          (click)="next.emit()"
        >
          <span class="material-symbols-rounded" aria-hidden="true">chevron_right</span>
        </button>
      </div>
    </nav>
  `,
  styles: [
    `
      .reader-bottom-bar {
        position: fixed;
        left: var(--sidebar-width, 0px);
        right: 0;
        bottom: var(--shell-bottom-offset, 0px);
        z-index: calc(var(--z-topbar) + 2);
        background-color: color-mix(in srgb, var(--surface) 86%, transparent);
        backdrop-filter: blur(var(--blur-md));
        -webkit-backdrop-filter: blur(var(--blur-md));
        border-top: 1px solid var(--surface-border);
      }

      .progress-track {
        height: 2px;
        background-color: var(--surface-border);
      }

      .progress-fill {
        height: 100%;
        background-color: var(--accent);
        transition: width var(--dur-normal) var(--ease-standard);
      }

      .nav-inner {
        height: 54px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .center-meta {
        flex: 1;
        min-width: 0;
        min-height: var(--touch-desktop);
        padding: 4px 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 1px;
        text-align: center;
        border-radius: var(--radius-sm);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .center-meta:hover {
          background-color: var(--surface-hover);
        }
      }

      .center-meta:active,
      .icon-btn:not(:disabled):active {
        background-color: var(--surface-variant);
      }

      .center-meta:focus-visible,
      .icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .ch-title {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 13px;
        font-weight: 600;
      }

      .ch-sub {
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .icon-btn[disabled] {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      @media (hover: hover) {
        .icon-btn[disabled]:hover {
          background-color: transparent;
        }
      }

      @media (pointer: coarse) {
        .center-meta {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BookReaderNavComponent {
  readonly chapterIndex = input.required<number>();
  readonly totalChapters = input.required<number>();
  readonly chapterTitle = input<string>('');
  readonly readingMinutes = input<number>(0);

  readonly previous = output<void>();
  readonly next = output<void>();
  readonly openToc = output<void>();

  readonly progressPercent = computed(() => {
    const total = Math.max(1, this.totalChapters());
    return Math.min(100, Math.round((this.chapterIndex() / total) * 100));
  });
}

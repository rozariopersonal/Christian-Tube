import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CaButtonComponent } from './primitives/ca-button.component';

@Component({
  selector: 'app-reader-spread-footer',
  standalone: true,
  imports: [CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="spread-footer" aria-label="Page navigation">
      <div class="progress-line" [style.width.%]="progressPct()"></div>

      <ca-button
        class="spread-nav-btn"
        variant="outlined"
        size="sm"
        leadingIcon="chevron_left"
        [disabled]="!canPrev()"
        (clicked)="prevPage.emit()"
      >
        Prev
      </ca-button>

      <span class="page-status" aria-live="polite">
        @if (label()) {
          @if (showChapterPicker()) {
            <button
              type="button"
              class="label-text chapter-picker"
              [attr.aria-label]="'Book and chapter selector: ' + label()"
              (click)="openChapterPicker.emit()"
            >
              {{ label() }}
            </button>
          } @else {
            <strong class="label-text">{{ label() }}</strong>
          }
          <span class="dot" aria-hidden="true">·</span>
        }
        <span>Page {{ page() }} of {{ totalPages() }}</span>
      </span>

      <ca-button
        class="spread-nav-btn"
        variant="outlined"
        size="sm"
        trailingIcon="chevron_right"
        [disabled]="!canNext()"
        (clicked)="nextPage.emit()"
      >
        Next
      </ca-button>
    </footer>
  `,
  styles: [
    `
      .spread-footer {
        position: relative;
        min-block-size: 52px;
        height: auto;
        padding: var(--space-1) var(--space-4);
        background-color: var(--reader-bg, var(--surface));
        border-top: var(--border-hairline) solid var(--reader-border, var(--surface-border));
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-shrink: 0;
      }

      @media (max-width: 400px) {
        .spread-footer {
          padding-inline: var(--space-2);
          gap: var(--space-2);
        }
      }

      .progress-line {
        position: absolute;
        top: -1px;
        left: 0;
        height: 2px;
        background-color: var(--accent);
        transition: width var(--dur-normal) var(--ease-standard);
      }

      .page-status {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: var(--text-body-sm);
        color: var(--reader-muted, var(--on-surface-muted));
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .label-text {
        color: var(--reader-fg, var(--on-surface));
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .chapter-picker {
        min-height: 44px;
        border-radius: var(--radius-sm);
        padding-inline: 6px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .chapter-picker:active {
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .chapter-picker:hover {
          background-color: var(--surface-hover);
        }
      }

      .chapter-picker:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .pill-chip {
        flex-shrink: 0;
      }

      .pill-chip:active:not(:disabled) {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      @media (hover: hover) {
        .pill-chip:hover:not(:disabled) {
          border-color: var(--accent);
        }
      }

      .pill-chip:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .pill-chip .material-symbols-rounded {
        font-size: 18px;
      }

      @media (pointer: coarse) {
        .pill-chip,
        .chapter-picker {
          min-block-size: var(--touch-min);
        }
      }
    `,
  ],
})
export class ReaderSpreadFooterComponent {
  readonly label = input<string>('');
  readonly showChapterPicker = input(false);
  readonly openChapterPicker = output<void>();
  readonly page = input<number>(1);
  readonly totalPages = input<number>(1);
  readonly hasPrevChapter = input<boolean>(false);
  readonly hasNextChapter = input<boolean>(false);

  readonly prevPage = output<void>();
  readonly nextPage = output<void>();

  readonly canPrev = computed(() => this.page() > 1 || this.hasPrevChapter());
  readonly canNext = computed(() => this.page() < this.totalPages() || this.hasNextChapter());
  readonly progressPct = computed(() => {
    const total = Math.max(1, this.totalPages());
    return Math.min(100, Math.round((this.page() / total) * 100));
  });
}

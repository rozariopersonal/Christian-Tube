import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-bible-reader-nav',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bible-bottom-bar">
      <div class="nav-inner max-width-box">
        <button
          type="button"
          class="nav-btn"
          aria-label="Previous chapter"
          title="Previous chapter (←)"
          [disabled]="!canPrev() || loading()"
          (click)="previous.emit()"
        >
          <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
        </button>

        <button
          type="button"
          class="center-meta"
          [attr.aria-busy]="loading()"
          [attr.aria-label]="
            'Book and chapter selector: ' + bookName() + ' ' + chapter() + ' (' + versionLabel() + ')'
          "
          (click)="openPicker.emit()"
        >
          <span class="ch-title">
            {{ bookName() }} {{ chapter() }}
            <span class="material-symbols-rounded ch-chev" aria-hidden="true">expand_more</span>
          </span>
          <span class="ch-sub">
            @if (loading()) {
              Loading chapter...
            } @else {
              {{ versionLabel() }} · {{ verseCount() }} verses
            }
          </span>
        </button>

        <button
          type="button"
          class="nav-btn"
          aria-label="Next chapter"
          title="Next chapter (→)"
          [disabled]="!canNext() || loading()"
          (click)="next.emit()"
        >
          <span class="material-symbols-rounded" aria-hidden="true">chevron_right</span>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .bible-bottom-bar {
        position: fixed;
        left: var(--sidebar-width, 0px);
        right: 0;
        bottom: var(--shell-bottom-offset, 0px);
        z-index: 32;
        background-color: color-mix(in srgb, var(--reader-surface, var(--surface)) 88%, transparent);
        color: var(--reader-fg, var(--on-surface));
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-top: 1px solid var(--reader-border, var(--surface-border));
        box-shadow: var(--shadow-1);
      }

      .nav-inner {
        height: 54px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .nav-btn {
        width: 48px;
        height: 48px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        background: transparent;
        border: none;
        color: var(--reader-muted, var(--on-surface-muted));
        cursor: pointer;
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .nav-btn:hover:not(:disabled) {
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }

        .center-meta:hover {
          background-color: var(--surface-hover);
        }
      }

      .nav-btn:active:not(:disabled),
      .center-meta:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .nav-btn:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .nav-btn:focus-visible,
      .center-meta:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .center-meta {
        flex: 1;
        min-width: 0;
        min-height: 48px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 1px;
        text-align: center;
        background: transparent;
        border: none;
        color: inherit;
        cursor: pointer;
        padding: 4px 8px;
        border-radius: var(--radius-md);
      }

      .ch-title {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 13px;
        font-weight: 600;
      }

      .ch-chev {
        font-size: 16px;
      }

      .ch-sub {
        font-size: 11px;
        color: var(--reader-muted, var(--on-surface-muted));
      }
    `,
  ],
})
export class BibleReaderNavComponent {
  readonly bookName = input.required<string>();
  readonly chapter = input.required<number>();
  readonly versionLabel = input.required<string>();
  readonly verseCount = input.required<number>();
  readonly canPrev = input<boolean>(true);
  readonly canNext = input<boolean>(true);
  readonly loading = input<boolean>(false);

  readonly previous = output<void>();
  readonly next = output<void>();
  readonly openPicker = output<void>();
}

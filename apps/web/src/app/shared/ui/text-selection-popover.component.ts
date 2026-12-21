import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HighlightUsageService } from '../services/highlight-usage.service';
import {
  ACCENT_COUNT,
  HIGHLIGHT_PALETTE,
  HighlightSwatch,
  SHADES_PER_ACCENT,
  contrastColorFor,
  migrateLegacyWebHex,
} from './highlight-palette';
import { InlineToolbarAnchor } from './text-highlight.util';

export const READER_HIGHLIGHT_SWATCHES = HIGHLIGHT_PALETTE.map((s) => s.hex);

@Component({
  selector: 'app-text-selection-popover',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="sel-popover"
      role="toolbar"
      aria-label="Reader actions"
      [class.stacked]="stacked()"
      [class.below]="anchor().placement === 'below'"
      [class.expanded]="paletteExpanded()"
      [style.top.px]="anchor().top"
      [style.left.px]="anchor().left"
      (mousedown)="!stacked() && $event.preventDefault()"
      (click)="$event.stopPropagation()"
    >
      @if (!stacked() && paletteExpanded() && anchor().placement !== 'below') {
        <div class="palette-panel top" role="group" aria-label="All highlight colours">
          @for (row of paletteRows; track $index) {
            <div class="palette-row">
              @for (s of row; track s.index) {
                <button
                  type="button"
                  class="swatch-btn"
                  [class.active]="isColorActive(s.hex)"
                  [attr.aria-pressed]="isColorActive(s.hex)"
                  [style.background-color]="s.hex"
                  [style.color]="contrastFor(s.hex)"
                  [attr.aria-label]="'Highlight ' + s.name"
                  [title]="s.name"
                  (click)="pickSwatch(s)"
                >
                  @if (isColorActive(s.hex)) {
                    <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                      >check</span
                    >
                  }
                </button>
              }
            </div>
          }
        </div>
      }

      @if (stacked()) {
        <div #swatchStrip class="swatch-strip" role="group" aria-label="Highlight colours">
          <span class="swatch-edge" aria-hidden="true"></span>
          <button
            type="button"
            class="pop-btn"
            title="Clear highlight"
            aria-label="Clear highlight"
            (click)="onClear()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">format_color_reset</span>
          </button>
          @for (s of orderedSwatches(); track s.index) {
            <button
              type="button"
              class="strip-swatch"
              [attr.data-swatch-active]="isColorActive(s.hex) ? 'true' : null"
              [attr.aria-pressed]="isColorActive(s.hex)"
              [attr.aria-label]="'Highlight ' + s.name"
              [title]="s.name"
              (click)="pickSwatch(s)"
            >
              <span
                class="swatch-btn"
                [class.active]="isColorActive(s.hex)"
                [style.background-color]="s.hex"
                [style.color]="contrastFor(s.hex)"
              >
                @if (isColorActive(s.hex)) {
                  <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                    >check</span
                  >
                }
              </span>
            </button>
          }
          <span class="swatch-edge" aria-hidden="true"></span>
        </div>
      }
      <div class="action-row">
        @if (!stacked()) {
          <div class="pop-group">
            @for (s of topSwatches(); track s.index) {
              <button
                type="button"
                class="swatch-btn"
                [class.active]="isColorActive(s.hex)"
                [attr.aria-pressed]="isColorActive(s.hex)"
                [style.background-color]="s.hex"
                [style.color]="contrastFor(s.hex)"
                [attr.aria-label]="'Highlight ' + s.name"
                [title]="s.name"
                (click)="pickSwatch(s)"
              >
                @if (isColorActive(s.hex)) {
                  <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                    >check</span
                  >
                }
              </button>
            }
            <button
              type="button"
              class="pop-btn expand-btn"
              [class.active]="paletteExpanded()"
              [attr.aria-expanded]="paletteExpanded()"
              [title]="paletteExpanded() ? 'Fewer colours' : 'More colours'"
              [attr.aria-label]="paletteExpanded() ? 'Fewer colours' : 'More colours'"
              (click)="paletteExpanded.set(!paletteExpanded())"
            >
              <span class="material-symbols-rounded" aria-hidden="true">
                {{ paletteExpanded() ? 'expand_less' : 'expand_more' }}
              </span>
            </button>
            <button
              type="button"
              class="pop-btn"
              title="Clear highlight"
              aria-label="Clear highlight"
              (click)="onClear()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">format_color_reset</span>
            </button>
          </div>

          <span class="pop-sep" aria-hidden="true"></span>
        }

        <div class="pop-group">
          @if (showAskAi()) {
            <button
              type="button"
              class="pop-btn active"
              title="Ask AI"
              aria-label="Ask AI"
              (click)="askAi.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
            </button>
          }
          @if (showBookmark()) {
            <button
              type="button"
              class="pop-btn"
              [class.active]="isBookmarked()"
              [attr.aria-pressed]="isBookmarked()"
              title="Bookmark"
              aria-label="Bookmark"
              (click)="toggleBookmark.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">bookmark</span>
            </button>
          }
          @if (showNote()) {
            <button
              type="button"
              class="pop-btn"
              [class.active]="hasNote()"
              [attr.aria-pressed]="hasNote()"
              title="Note"
              aria-label="Note"
              (click)="openNote.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">edit_note</span>
            </button>
          }
          @if (showCompare()) {
            <button
              type="button"
              class="pop-btn"
              title="Compare"
              aria-label="Compare"
              (click)="compare.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">compare_arrows</span>
            </button>
          }
          @if (showCopy()) {
            <button
              type="button"
              class="pop-btn"
              title="Copy"
              aria-label="Copy"
              (click)="copy.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">content_copy</span>
            </button>
          }
          @if (showShare()) {
            <button
              type="button"
              class="pop-btn"
              title="Share"
              aria-label="Share"
              (click)="share.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">share</span>
            </button>
          }
          @if (showCrossRefs()) {
            <button
              type="button"
              class="pop-btn"
              title="Cross-References"
              aria-label="Cross-References"
              (click)="openCrossRefs.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">alt_route</span>
            </button>
          }
          @if (crossRefCount() > 0) {
            <button
              type="button"
              class="pop-chip"
              title="Cross-References"
              aria-label="Cross-Refs"
              (click)="openCrossRefs.emit()"
            >
              ↗ {{ crossRefCount() }}
            </button>
          }
          @if (studyTermCount() > 0) {
            <button
              type="button"
              class="pop-chip"
              title="Study & Lexicon"
              aria-label="Study"
              (click)="openStudy.emit()"
            >
              <span class="material-symbols-rounded chip-ic" aria-hidden="true">school</span>
              {{ studyTermCount() }}
            </button>
          }
          @if (showClose()) {
            <button
              type="button"
              class="pop-btn close-btn"
              title="Close"
              aria-label="Close"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
      </div>

      @if (!stacked() && paletteExpanded() && anchor().placement === 'below') {
        <div class="palette-panel bottom" role="group" aria-label="All highlight colours">
          @for (row of paletteRows; track $index) {
            <div class="palette-row">
              @for (s of row; track s.index) {
                <button
                  type="button"
                  class="swatch-btn"
                  [class.active]="isColorActive(s.hex)"
                  [attr.aria-pressed]="isColorActive(s.hex)"
                  [style.background-color]="s.hex"
                  [style.color]="contrastFor(s.hex)"
                  [attr.aria-label]="'Highlight ' + s.name"
                  [title]="s.name"
                  (click)="pickSwatch(s)"
                >
                  @if (isColorActive(s.hex)) {
                    <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                      >check</span
                    >
                  }
                </button>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .sel-popover {
        position: fixed;
        transform: translate(-50%, -100%);
        z-index: var(--z-popover);
        display: flex;
        flex-direction: column;
        align-items: center;
        max-width: min(560px, calc(100vw - 16px));
        width: max-content;
        border-radius: var(--radius-xl);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        box-shadow: var(--shadow-3);
        overflow: hidden;
      }

      button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .sel-popover.below {
        transform: translate(-50%, 0);
      }

      .action-row {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: 6px;
        min-height: var(--control-md);
        max-width: 100%;
        overflow-x: auto;
        scrollbar-width: none;
        padding: 6px 10px;
      }

      .stacked {
        max-width: min(400px, calc(100vw - 16px));
      }

      .stacked .action-row,
      .swatch-strip {
        box-sizing: border-box;
        min-width: 0;
        justify-content: start;
        padding: var(--space-1);
        scrollbar-width: thin;
      }

      .stacked .action-row::-webkit-scrollbar {
        display: initial;
      }

      .swatch-strip {
        display: flex;
        width: 0;
        min-width: 100%;
        padding-inline: 0;
        overflow-x: auto;
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      /* Keep space after the last swatch inside the scrollable strip too. */
      .swatch-edge {
        flex: 0 0 12px;
      }

      .stacked .pop-btn,
      .stacked .pop-chip,
      .strip-swatch {
        min-width: 44px;
        min-height: 44px;
        flex: 0 0 auto;
        display: grid;
        place-items: center;
        padding: 0;
      }

      .stacked .pop-chip {
        grid-auto-flow: column;
      }
      .stacked .pop-btn .material-symbols-rounded {
        font-size: 23px;
      }
      .stacked button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .action-row::-webkit-scrollbar {
        display: none;
      }

      .palette-panel {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 10px var(--space-3);
        width: 100%;
        background-color: var(--surface);
      }

      .palette-panel.top {
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .palette-panel.bottom {
        border-top: var(--border-hairline) solid var(--surface-border);
      }

      .palette-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
      }

      .pop-group {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: var(--space-1);
        flex-shrink: 0;
      }

      .swatch-btn {
        width: 22px;
        height: 22px;
        border-radius: var(--radius-pill);
        border: 1.5px solid var(--surface-border-strong);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        transition:
          transform var(--dur-instant) var(--ease-standard),
          border-color var(--dur-instant) var(--ease-standard);
      }

      .swatch-btn:active {
        transform: scale(0.94);
      }

      @media (hover: hover) {
        .swatch-btn:hover {
          transform: scale(1.12);
        }
      }

      .swatch-btn.active {
        border-color: var(--on-surface);
        box-shadow: 0 0 0 1.5px var(--on-surface);
      }

      .swatch-check {
        font-size: 13px;
        font-weight: 700;
        line-height: 1;
      }

      .pop-sep {
        width: 1px;
        height: 20px;
        background-color: var(--surface-border);
        flex-shrink: 0;
      }

      .pop-btn {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        color: var(--on-surface);
        transition:
          background-color var(--dur-instant) var(--ease-standard),
          color var(--dur-instant) var(--ease-standard);
      }

      .pop-btn:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .pop-btn:hover {
          background-color: var(--surface-hover);
        }
      }

      .pop-btn.active {
        color: var(--accent-text);
        background-color: var(--accent-soft);
      }

      .pop-btn .material-symbols-rounded {
        font-size: 17px;
      }

      .pop-chip {
        height: 26px;
        padding: 0 var(--space-2);
        border-radius: var(--radius-pill);
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        font-size: var(--text-label-md);
        font-weight: 700;
        color: var(--accent-text);
        background-color: var(--accent-soft);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          background-color var(--dur-instant) var(--ease-standard),
          border-color var(--dur-instant) var(--ease-standard);
      }

      .pop-chip:active {
        border-color: var(--accent);
        background-color: var(--surface-hover);
      }

      @media (hover: hover) {
        .pop-chip:hover {
          border-color: var(--accent);
        }
      }

      .pop-chip .chip-ic {
        font-size: 14px;
      }

      @media (pointer: coarse) {
        .pop-btn,
        .pop-chip,
        .strip-swatch {
          min-width: 44px;
          min-height: 44px;
        }
      }
    `,
  ],
})
export class TextSelectionPopoverComponent {
  private readonly usage = inject(HighlightUsageService);

  readonly anchor = input.required<InlineToolbarAnchor>();
  readonly stacked = input(false);
  readonly showCrossRefs = input(false);
  readonly allSwatches = HIGHLIGHT_PALETTE;
  readonly activeColor = input<string | null>(null);
  readonly showAskAi = input<boolean>(false);
  readonly showBookmark = input<boolean>(false);
  readonly isBookmarked = input<boolean>(false);
  readonly showNote = input<boolean>(false);
  readonly hasNote = input<boolean>(false);
  readonly showCompare = input<boolean>(false);
  readonly showCopy = input<boolean>(true);
  readonly showShare = input<boolean>(true);
  readonly showClose = input<boolean>(true);
  readonly crossRefCount = input<number>(0);
  readonly studyTermCount = input<number>(0);

  readonly highlight = output<string>();
  readonly clear = output<void>();
  readonly askAi = output<void>();
  readonly toggleBookmark = output<void>();
  readonly openNote = output<void>();
  readonly compare = output<void>();
  readonly copy = output<void>();
  readonly share = output<void>();
  readonly openCrossRefs = output<void>();
  readonly openStudy = output<void>();
  readonly closed = output<void>();

  private readonly swatchStrip = viewChild<ElementRef<HTMLElement>>('swatchStrip');

  readonly paletteExpanded = signal(false);
  readonly topSwatches = signal<HighlightSwatch[]>(this.usage.topSwatches(3));
  readonly orderedSwatches = signal<HighlightSwatch[]>(
    this.usage.topSwatches(HIGHLIGHT_PALETTE.length),
  );

  constructor() {
    effect(() => {
      if (!this.stacked()) return;
      const strip = this.swatchStrip()?.nativeElement;
      const active = this.activeColor();
      if (!strip || !active) return;
      queueMicrotask(() => {
        const activeBtn = strip.querySelector<HTMLElement>('[data-swatch-active="true"]');
        activeBtn?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
      });
    });
  }

  readonly paletteRows: readonly (readonly HighlightSwatch[])[] = Array.from(
    { length: SHADES_PER_ACCENT },
    (_, shade) => HIGHLIGHT_PALETTE.slice(shade * ACCENT_COUNT, (shade + 1) * ACCENT_COUNT),
  );

  contrastFor(hex: string): string {
    return contrastColorFor(hex);
  }

  isColorActive(swatchHex: string): boolean {
    const active = this.activeColor();
    if (!active) return false;
    const normalizedActive = migrateLegacyWebHex(active).slice(0, 7).toUpperCase();
    return normalizedActive === swatchHex.toUpperCase();
  }

  pickSwatch(swatch: HighlightSwatch): void {
    if (this.isColorActive(swatch.hex)) {
      this.paletteExpanded.set(false);
      this.clear.emit();
      return;
    }
    this.usage.record(swatch.index);
    this.paletteExpanded.set(false);
    this.highlight.emit(swatch.hex);
  }

  onClear(): void {
    this.paletteExpanded.set(false);
    this.clear.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.paletteExpanded()) {
      this.paletteExpanded.set(false);
    }
  }
}
